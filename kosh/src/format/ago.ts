/** "just now", "12 minutes ago", "3 hours ago", "2 days ago". */
export function agoLabel(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60000);
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  return min < 1 ? 'just now' : min < 60 ? say(min, 'minute') : min < 1440 ? say(Math.floor(min / 60), 'hour') : say(Math.floor(min / 1440), 'day');
}
