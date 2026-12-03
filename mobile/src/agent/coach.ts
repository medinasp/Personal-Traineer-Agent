/**
 * Orquestrador do Coach rodando no celular: loop de tool-calling com a Groq +
 * historico da conversa no SQLite local. Equivalente a app/agent/runner.py,
 * mas 100% no aparelho (so a chamada ao modelo sai pra internet).
 */
import { all, nowIso, run } from "../db/index";
import { emitChange, syncNow } from "../db/sync";
import { qc } from "../queryClient";
import {
  chatCompletion,
  CoachConfigError,
  CoachOfflineError,
  CoachRateLimitError,
  isConfigured,
  type ChatMessage,
} from "./groq";
import { getPool, maintain } from "./modelPool";
import { callTool, TOOLS } from "./tools";

export { CoachConfigError, CoachOfflineError, CoachRateLimitError, isConfigured };

const SYSTEM_PROMPT =
  "Você é o Coach, assistente de musculação num app pessoal. Responda em pt-BR, prático e baseado em evidência. " +
  "Use as ferramentas para agir (criar treino/exercício, registrar diário) e confirme em uma frase. " +
  "Se faltar info essencial (ex.: em qual treino registrar), pergunte antes. " +
  "Para progressão/diagnóstico, cruze consultar_perfil e consultar_historico. " +
  "Em dúvidas de treino/dieta, use buscar_evidencia ANTES e cite a fonte (título/ano); sem base, diga que é geral. " +
  "Não invente números nem estudos. Informativo, não substitui profissional. Seja conciso.";

const MAX_TOOL_LOOPS = 8;
const MAX_HISTORY = 6; // janela curta: cada mensagem reenviada conta no limite de tokens/minuto da Groq

// "fallback pegajoso": uma vez que um modelo de fallback responde, os próximos turnos
// começam nele (evita desperdiçar um 429 no primário esgotado); volta a testar o primário após STICKY_MS.
let preferredStart = 0;
let preferredAt = 0;
const STICKY_MS = 2 * 60 * 1000;
function pickStart(poolLen: number): number {
  if (preferredStart > 0 && Date.now() - preferredAt < STICKY_MS) {
    return Math.min(preferredStart, Math.max(0, poolLen - 1));
  }
  return 0;
}
function rememberWorking(i: number): void {
  if (i > 0) {
    preferredStart = i;
    preferredAt = Date.now();
  } else {
    preferredStart = 0; // primário voltou a responder -> reseta
    preferredAt = 0;
  }
}

export interface ChatRow {
  id: number;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export async function getHistory(): Promise<ChatRow[]> {
  return all<ChatRow>("SELECT id, role, content, created_at FROM chat_message ORDER BY id");
}

async function addMessage(role: "user" | "assistant", content: string): Promise<void> {
  await run("INSERT INTO chat_message (role, content, created_at) VALUES (?,?,?)", [role, content, nowIso()]);
}

export async function clearHistory(): Promise<void> {
  await run("DELETE FROM chat_message");
}

export interface CoachReply {
  reply: string;
  actions: string[];
}

export async function runChat(userText: string): Promise<CoachReply> {
  if (!isConfigured()) {
    return { reply: "O Coach não está configurado (falta a chave da Groq no app).", actions: [] };
  }

  // contexto: ultimas mensagens + a nova do usuario
  const prior = (await getHistory()).slice(-MAX_HISTORY);
  const messages: ChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];
  for (const m of prior) messages.push({ role: m.role, content: m.content });
  messages.push({ role: "user", content: userText });

  await addMessage("user", userText);

  const actions: string[] = [];
  let reply = "";
  let pool = await getPool();
  let modelIdx = pickStart(pool.length); // começa pelo modelo que vinha respondendo (pegajoso)
  let healed = false; // ja tentamos regenerar o pool neste turno? (evita loop)

  try {
    for (let i = 0; i < MAX_TOOL_LOOPS; i++) {
      let choice;
      try {
        choice = await chatCompletion(messages, TOOLS, pool, modelIdx);
      } catch (e) {
        // cadeia inteira bateu limite -> tenta regenerar o pool (descobre modelo fresco) e repetir uma vez
        if (e instanceof CoachRateLimitError && !healed) {
          healed = true;
          const res = await maintain(true);
          if (res.added.length > 0) {
            pool = res.models;
            modelIdx = Math.max(0, pool.indexOf(res.added[0])); // comeca pelo modelo novo
            continue;
          }
        }
        throw e; // nada novo pra tentar -> cai no catch externo (vira mensagem amigavel persistida)
      }
      modelIdx = choice.modelIndex;
      rememberWorking(modelIdx);
      if (choice.tool_calls && choice.tool_calls.length > 0) {
        messages.push({ role: "assistant", content: choice.content || "", tool_calls: choice.tool_calls });
        for (const tc of choice.tool_calls) {
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(tc.function.arguments || "{}");
          } catch {
            args = {};
          }
          const [content, action] = await callTool(tc.function.name, args);
          if (action) actions.push(action);
          messages.push({ role: "tool", tool_call_id: tc.id, name: tc.function.name, content });
        }
        continue;
      }
      reply = choice.content || "";
      break;
    }
    if (!reply) reply = "Me enrolei processando isso. Pode reformular?";
  } catch (e) {
    // erro vira mensagem (offline / limite+tempo / config) e é PERSISTIDA, pra não sumir ao recarregar
    reply =
      e instanceof CoachRateLimitError || e instanceof CoachOfflineError || e instanceof CoachConfigError
        ? (e as Error).message
        : "O Coach teve um erro inesperado. Tente de novo.";
  }

  await addMessage("assistant", reply);

  // o agente pode ter mexido em treinos/exercicios/sessoes -> refaz leituras locais e sincroniza
  if (actions.length > 0) {
    qc.invalidateQueries();
    emitChange();
    void syncNow();
  }

  return { reply, actions };
}
