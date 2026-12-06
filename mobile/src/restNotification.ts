/**
 * Alerta de fim do descanso (Android, via Notifee).
 *
 * Só UM aviso: quando o tempo zera, dispara uma notificação AGENDADA (trigger por
 * timestamp) que desce como BANNER (heads-up) por cima do app atual — mesmo com o
 * app minimizado ou você noutro app (YouTube, música) — e é 100% SILENCIOSA: sem
 * som, sem vibração. Banner em vez de tela cheia, igual em qualquer versão do
 * Android. Não há notificação fixa de contagem.
 */
import notifee, { AlarmType, AndroidImportance, TriggerType, type TimestampTrigger } from "@notifee/react-native";
import { Platform } from "react-native";

const END_ID = "rest-end";
// id com sufixo porque as configs de um canal NÃO podem ser alteradas depois de criado:
// versões antigas criaram "rest-alert" com som/vibração; este é um canal novo, silencioso.
const CHANNEL_ID = "rest-end-silent-v2";
let channel: string | null = null;
let ready = false;

async function ensure(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  if (!ready) {
    await notifee.requestPermission();
    channel = await notifee.createChannel({
      id: CHANNEL_ID,
      name: "Fim do descanso",
      importance: AndroidImportance.HIGH, // necessário p/ aparecer sobre outros apps (full-screen/heads-up)
      vibration: false, // sem vibração
      // sound omitido => sem som (o padrão do canal é "nenhum som")
    });
    ready = true;
  }
  return true;
}

/** Agenda o alerta visual e silencioso de fim do descanso para `deadlineMs`. */
export async function scheduleRest(deadlineMs: number): Promise<void> {
  try {
    if (!(await ensure())) return;
    await cancelRest();
    if (deadlineMs <= Date.now() + 500) return;

    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: deadlineMs,
      // alarme-despertador: dispara EXATO mesmo em Doze / bateria agressiva (Samsung).
      alarmManager: { type: AlarmType.SET_ALARM_CLOCK },
    };
    await notifee.createTriggerNotification(
      {
        id: END_ID,
        title: "Descanso acabou",
        body: "Bora pra próxima série.",
        android: {
          channelId: channel!,
          importance: AndroidImportance.HIGH, // HIGH => desce como banner (heads-up) por cima do app
          smallIcon: "ic_launcher",
          pressAction: { id: "default" }, // toque -> abre o app
          autoCancel: true,
          timeoutAfter: 60000, // some sozinha após 1 min se você não tocar
          // sem fullScreenAction (banner, não tela cheia); sem sound/vibrationPattern => silencioso
        },
      },
      trigger,
    );
  } catch {
    /* sem permissão/indisponível: o cronômetro segue dentro do app */
  }
}

/** Compat: não há mais notificação fixa de contagem. Mantido como no-op. */
export async function hideCountdown(): Promise<void> {}

/** Cancela o alerta de fim agendado (ao pausar/resetar o descanso). */
export async function cancelRest(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await notifee.cancelTriggerNotification(END_ID);
    await notifee.cancelNotification(END_ID);
  } catch {
    /* ignora */
  }
}
