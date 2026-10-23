/**
 * Real-Time Confusion Aggregator with K-Anonymity Gate
 * Author: Arya Revuru (@arya)
 * 
 * Aggregates student confusion signals into 15-second buckets while guaranteeing
 * student anonymity and preventing rate-swamping.
 */

class ConfusionAggregator {
  constructor(bucketDurationMs = 15000, kAnonymityThreshold = 5) {
    this.bucketDurationMs = bucketDurationMs;
    this.kAnonymityThreshold = kAnonymityThreshold;
    // Map<sessionId, Map<bucketTimestamp, Set<anonymousStudentToken>>>
    this.buckets = new Map();
    // Map<sessionId, Set<studentToken>> tracking active session participants
    this.activeParticipants = new Map();
  }

  registerParticipant(sessionId, studentToken) {
    if (!this.activeParticipants.has(sessionId)) {
      this.activeParticipants.set(sessionId, new Set());
    }
    this.activeParticipants.get(sessionId).add(studentToken);
  }

  removeParticipant(sessionId, studentToken) {
    if (this.activeParticipants.has(sessionId)) {
      this.activeParticipants.get(sessionId).delete(studentToken);
    }
  }

  getActiveParticipantCount(sessionId) {
    return this.activeParticipants.has(sessionId) ? this.activeParticipants.get(sessionId).size : 0;
  }

  recordTap(sessionId, studentToken, timestamp = Date.now()) {
    this.registerParticipant(sessionId, studentToken);

    if (!this.buckets.has(sessionId)) {
      this.buckets.set(sessionId, new Map());
    }

    const sessionBuckets = this.buckets.get(sessionId);
    // Align to the nearest 15-second bucket boundary
    const bucketKey = Math.floor(timestamp / this.bucketDurationMs) * this.bucketDurationMs;

    if (!sessionBuckets.has(bucketKey)) {
      sessionBuckets.set(bucketKey, new Set());
    }

    // Add student token (Set automatically deduplicates repeated taps in the same bucket)
    sessionBuckets.get(bucketKey).add(studentToken);

    return {
      bucketKey,
      tapRecorded: true,
      participantCount: this.getActiveParticipantCount(sessionId)
    };
  }

  /**
   * Returns formatted heatmap data for the lecturer.
   * If connected students < kAnonymityThreshold, the signal is masked to protect anonymity.
   */
  getHeatmap(sessionId, lastNBuckets = 20) {
    const participantCount = this.getActiveParticipantCount(sessionId);
    const isDisplayable = participantCount >= this.kAnonymityThreshold;

    const sessionBuckets = this.buckets.get(sessionId);
    if (!sessionBuckets) {
      return {
        sessionId,
        isDisplayable,
        participantCount,
        kThreshold: this.kAnonymityThreshold,
        buckets: []
      };
    }

    const sortedKeys = Array.from(sessionBuckets.keys()).sort((a, b) => a - b).slice(-lastNBuckets);
    const buckets = sortedKeys.map(timestamp => ({
      timestamp,
      count: isDisplayable ? sessionBuckets.get(timestamp).size : 0,
      masked: !isDisplayable
    }));

    return {
      sessionId,
      isDisplayable,
      participantCount,
      kThreshold: this.kAnonymityThreshold,
      buckets
    };
  }
}

module.exports = { ConfusionAggregator };
