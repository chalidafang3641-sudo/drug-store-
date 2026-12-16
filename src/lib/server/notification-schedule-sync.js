import { notifySchedulerService, runtimeVar } from './platform.js';

export async function notificationScheduleStatus(config, sync = false) {
  const service = notifySchedulerService();
  if (!service) {
    console.error('Notification schedule sync failed: missing NOTIFY_SCHEDULER binding');
    return { state: 'unavailable', time: config.notify_time };
  }
  try {
    const response = await service.fetch('https://drugstore-notification-cron/schedule', {
      method: sync ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + runtimeVar('NOTIFY_CONTROL_KEY') },
      redirect: 'manual',
      signal: AbortSignal.timeout(12000)
    });
    if (response.ok) {
      const schedule = await response.json();
      if (schedule.time === config.notify_time && schedule.state === (config.notification_enabled ? 'active' : 'disabled')) return schedule;
    }
  } catch (error) {
    console.error('Notification schedule sync failed:', error instanceof Error ? `${error.name}: ${error.message}` : 'unknown');
  }
  return { state: 'unavailable', time: config.notify_time };
}
