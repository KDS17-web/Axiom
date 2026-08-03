export type ProductEvent = 'signup_completed' | 'data_connected' | 'insight_viewed' | 'draft_viewed' | 'checkout_started' | 'checkout_completed';
export function trackEvent(event: ProductEvent, payload?: Record<string, unknown>): void {
  void fetch('/events', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event, payload }) }).catch(() => undefined);
}
