/**
 * Notificações do descanso (Android, via Notifee):
 *  - COUNTDOWN: notificação fixa (ongoing) que conta REGRESSIVO até o alvo, ticando
 *    nativamente em segundo plano.
 *  - ALERTA: notificação AGENDADA (trigger por timestamp) que dispara sozinha quando
 *    o tempo zera — mesmo com o app minimizado/fechado — com som, vibração e
 *    full-screen (sobrepõe a tela). É o que faltava antes (não havia evento de fim).
 */
import notifee, { AndroidImportance, TriggerType, type TimestampTrigger } from "@notifee/react-native";
import { Platform } from "react-native";

const COUNTDOWN_ID = "rest-countdown";
const END_ID = "rest-end";
let countdownChannel: string | null = null;
let alertChannel: string | null = null;
let ready = false;

async function ensure(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  if (!ready) {
    await notifee.requestPermission();
    countdownChannel = await notifee.createChannel({
      id: "rest",
      name: "Descanso (contagem)",
      importance: AndroidImportance.LOW, // silenciosa: só fixa na barra, ticando
    });
    alertChannel = await notifee.createChannel({
      id: "rest-alert",
      name: "Fim do descanso",
      importance: AndroidImportance.HIGH, // som + heads-up/full-screen
      vibration: true,
    });
    ready = true;
  }
  return true;
}

/** Mostra a contagem fixa E agenda o alerta de fim para `deadlineMs`. */
export async function scheduleRest(deadlineMs: number): Promise<void> {
  try {
    if (!(await ensure())) return;
    await cancelRest();

    // 1) notificação fixa, regressiva até o alvo
    await notifee.displayNotification({
      id: COUNTDOWN_ID,
      title: "Descanso",
      android: {
        channelId: countdownChannel!,
        ongoing: true,
        onlyAlertOnce: true,
        showChronometer: true,
        chronometerDirection: "down",
        timestamp: deadlineMs,
        smallIcon: "ic_launcher",
        pressAction: { id: "default" },
        importance: AndroidImportance.LOW,
      },
    });

    // 2) alerta agendado — dispara sozinho ao zerar, sobrepondo a tela
    if (deadlineMs > Date.now() + 500) {
      const trigger: TimestampTrigger = {
        type: TriggerType.TIMESTAMP,
        timestamp: deadlineMs,
        alarmManager: { allowWhileIdle: true },
      };
      await notifee.createTriggerNotification(
        {
          id: END_ID,
          title: "Descanso acabou!",
          body: "Bora pra próxima série.",
          android: {
            channelId: alertChannel!,
            importance: AndroidImportance.HIGH,
            smallIcon: "ic_launcher",
            sound: "default",
            vibrationPattern: [300, 500, 300, 500],
            fullScreenAction: { id: "default" }, // sobrepõe a tela
            pressAction: { id: "default" },
            autoCancel: true,
            timeoutAfter: 60000,
          },
        },
        trigger,
      );
    }
  } catch {
    /* sem permissão/indisponível: o cronômetro segue dentro do app */
  }
}

/** Cancela SÓ a contagem fixa (usar ao zerar: o alerta de fim deve permanecer). */
export async function hideCountdown(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await notifee.cancelNotification(COUNTDOWN_ID);
  } catch {
    /* ignora */
  }
}

/** Cancela a contagem fixa e o alerta agendado. */
export async function cancelRest(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await notifee.cancelNotification(COUNTDOWN_ID);
    await notifee.cancelTriggerNotification(END_ID);
    await notifee.cancelNotification(END_ID);
  } catch {
    /* ignora */
  }
}
