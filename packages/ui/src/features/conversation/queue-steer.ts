import type { QueueDelivery } from "@codebot/contracts/ipc";

export type SteerDelivery = (deliveryId: string) => Promise<void> | undefined;

export function compareQueuePosition(left: QueueDelivery, right: QueueDelivery): number {
  const leftPosition = left.position ?? Number.MAX_SAFE_INTEGER;
  const rightPosition = right.position ?? Number.MAX_SAFE_INTEGER;
  return leftPosition - rightPosition || left.createdAt.localeCompare(right.createdAt);
}

export function nextSteerableDelivery(
  deliveries: readonly QueueDelivery[],
  sendsNow = false,
): QueueDelivery | undefined {
  const queued = deliveries.filter((delivery) => delivery.status === "queued").sort(compareQueuePosition);
  if (sendsNow && queued[0]?.editing) return undefined;
  return queued.find((delivery) => !delivery.editing);
}
