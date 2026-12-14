import { sendNotification, setVapidDetails } from 'web-push';
import { getDb } from '../../config/database.js';

const publicKey = process.env.VAPID_PUBLIC_KEY || '';
const privateKey = process.env.VAPID_PRIVATE_KEY || '';
const subject = process.env.VAPID_SUBJECT || 'mailto:info@teamdecision.ir';

let configured = false;
if (publicKey && privateKey) {
  try {
    setVapidDetails(subject, publicKey, privateKey);
    configured = true;
  } catch (err) {
    console.error('[push] invalid VAPID configuration:', err instanceof Error ? err.message : err);
  }
}

export function getVapidPublicKey(): string | null {
  return configured ? publicKey : null;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!configured) return;
  try {
    const db = await getDb();
    const { rows: prefRows } = await db.query(
      'SELECT push_enabled FROM notification_preferences WHERE user_id = $1',
      [userId],
    );
    if (prefRows[0] && (prefRows[0] as { push_enabled?: boolean }).push_enabled === false) {
      return;
    }
    const { rows } = await db.query(
      'SELECT subscription FROM push_subscriptions WHERE user_id = $1',
      [userId],
    );
    for (const row of rows as { subscription: string }[]) {
      try {
        const subscription = JSON.parse(row.subscription);
        await sendNotification(subscription, JSON.stringify(payload));
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]).catch(() => {});
        } else {
          console.error('[push] send failed:', err instanceof Error ? err.message : err);
        }
      }
    }
  } catch (err) {
    console.error('[push] lookup failed:', err instanceof Error ? err.message : err);
  }
}
