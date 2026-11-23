import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { cancelRest, hideCountdown, scheduleRest } from "./restNotification";

export const DEFAULT_REST = 90; // 1:30 padrão
const MIN_REST = 5;
const MAX_REST = 60 * 60;

function clamp(s: number): number {
  return Math.max(MIN_REST, Math.min(MAX_REST, Math.round(s)));
}

interface RestTimerValue {
  remaining: number; // segundos restantes
  duration: number; // alvo configurado (s)
  running: boolean;
  toggle: () => void; // iniciar/pausar
  reset: () => void; // volta ao alvo, parado
  setDuration: (s: number) => void;
  addSeconds: (delta: number) => void;
}

const Ctx = createContext<RestTimerValue | null>(null);

/**
 * Cronômetro de descanso REGRESSIVO e global (não para ao sair da tela).
 * Baseado em timestamp (preciso em background). Ao zerar, uma notificação
 * agendada dispara sozinha, sobrepondo a tela (ver restNotification).
 */
export function RestTimerProvider({ children }: { children: ReactNode }) {
  const [duration, setDurationState] = useState(DEFAULT_REST);
  const [running, setRunning] = useState(false);
  const deadline = useRef<number | null>(null); // epoch ms do fim, quando rodando
  const [paused, setPaused] = useState(DEFAULT_REST); // restante quando parado
  const [, tick] = useState(0);

  // tick de UI enquanto roda
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(iv);
  }, [running]);

  const remaining =
    running && deadline.current != null
      ? Math.max(0, Math.round((deadline.current - Date.now()) / 1000))
      : paused;

  // chegou a zero com o app aberto -> para (o alerta agendado já dispara sozinho)
  useEffect(() => {
    if (running && remaining <= 0) {
      deadline.current = null;
      setPaused(0);
      setRunning(false);
      void hideCountdown(); // só tira a contagem fixa; o alerta de fim já disparou e deve permanecer
    }
  }, [running, remaining]);

  function start() {
    const secs = remaining > 0 ? remaining : duration; // se zerado, reinicia do alvo
    const dl = Date.now() + secs * 1000;
    deadline.current = dl;
    setPaused(secs);
    setRunning(true);
    void scheduleRest(dl);
  }
  function pause() {
    const rem = remaining;
    deadline.current = null;
    setPaused(rem);
    setRunning(false);
    void cancelRest();
  }
  function toggle() {
    if (running) pause();
    else start();
  }
  function reset() {
    deadline.current = null;
    setRunning(false);
    setPaused(duration);
    void cancelRest();
  }
  function setDuration(s: number) {
    const v = clamp(s);
    setDurationState(v);
    if (running) {
      const dl = Date.now() + v * 1000;
      deadline.current = dl;
      setPaused(v);
      void scheduleRest(dl);
    } else {
      setPaused(v);
    }
  }
  function addSeconds(delta: number) {
    if (running && deadline.current != null) {
      const dl = Math.max(Date.now() + 1000, deadline.current + delta * 1000);
      deadline.current = dl;
      void scheduleRest(dl);
    } else {
      setPaused((r) => clamp(r + delta));
    }
  }

  return (
    <Ctx.Provider value={{ remaining, duration, running, toggle, reset, setDuration, addSeconds }}>
      {children}
    </Ctx.Provider>
  );
}

export function useRestTimer(): RestTimerValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRestTimer fora do RestTimerProvider");
  return v;
}
