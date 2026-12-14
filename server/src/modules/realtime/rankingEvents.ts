import type { RankingSnapshot, RankingSubscribeAck } from '../../../../shared/ranking.js';

export function rankingRoom(eventId: string): string {
  return `event:${eventId}:ranking`;
}

export type SubscribeResult = RankingSubscribeAck;

export function snapshotEvents(snapshot: RankingSnapshot) {
  return {
    snapshot,
    updated: {
      eventId: snapshot.eventId,
      version: snapshot.version,
      instanceId: snapshot.instanceId,
    },
    stats: {
      eventId: snapshot.eventId,
      version: snapshot.version,
      instanceId: snapshot.instanceId,
      eventStatus: snapshot.eventStatus,
      stats: snapshot.stats,
    },
    status: {
      eventId: snapshot.eventId,
      version: snapshot.version,
      instanceId: snapshot.instanceId,
      status: snapshot.eventStatus,
    },
  };
}
