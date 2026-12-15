import { isCloudflare } from './api-runtime.js';
import { notifySchedulerService, runtimeVar } from './platform.js';

export async function notificationScheduleStatus(config, sync = false) {
  try {
    const service = notifySchedulerService();
    const url = service ? 'https://drugstore-notification-cron/schedule' : runtimeVar('NOTIFY_CONTROL_URL');
    const fetcher = service ? service.fetch.bind(service) : fetch;
    const init = {
      method: sync ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + runtimeVar('NOTIFY_CONTROL_KEY') },
      redirect: 'manual',
      signal: AbortSignal.timeout(12000)
    };
    if (!service && !isCloudflare) init.cache = 'no-store';
    const response = await fetcher(url, init);
    if (response.ok) {
      const schedule = await response.json();
      if (schedule.time === config.notify_time && schedule.state === (config.notification_enabled ? 'active' : 'disabled')) return schedule;
    }
  } catch (error) {
    console.error('Notification schedule sync failed:', error instanceof Error ? `${error.name}: ${error.message}` : 'unknown');
  }
  return { state: 'unavailable', time: config.notify_time };
}
