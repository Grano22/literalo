/** Only web pages. Other addresses could run scripts. */
export function isAddress(text: string) {
  const url = URL.parse(text);
  return !!url && /^https?:$/.test(url.protocol) && !!url.hostname;
}
/** What a person typed as an address, or nothing when it is none. */
export function addressOf(text: string) {
  const typed = text.trim();
  if (!typed) return;
  const whole = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(typed)
    ? typed
    : "https://" + typed;
  const url = /\s/.test(typed) ? null : URL.parse(whole);
  // A single word is more likely a mistake than a computer.
  if (!url || !/\.|^localhost$|^\[/.test(url.hostname)) return;
  return isAddress(url.href) && url.href.length <= 2000 ? url.href : undefined;
}
