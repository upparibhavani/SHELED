import { config } from '../config/env.js';

const EARTH_RADIUS_METERS = 6371000;

export function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function classifyRiskScore(score) {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return 'UNKNOWN';
  }
  if (score <= 34) return 'GREEN';
  if (score <= 69) return 'YELLOW';
  return 'RED';
}

const CATEGORY_SEVERITY = {
  ASSAULT: 1.0,
  STALKING: 0.9,
  HARASSMENT: 0.85,
  SUSPICIOUS_ACTIVITY: 0.7,
  UNSAFE_ISOLATED_ROAD: 0.65,
  POOR_STREET_LIGHTING: 0.55,
  OTHER: 0.45,
};

function computeTimeOfDayRisk(referenceDate) {
  const hour = referenceDate.getHours();
  if (hour >= 22 || hour < 5) {
    return { score: 80, label: 'Late night (22:00–05:00): elevated isolation risk' };
  }
  if (hour >= 19 || hour < 6) {
    return { score: 55, label: 'Evening / early dawn: reduced visibility' };
  }
  return { score: 20, label: 'Daytime hours: standard visibility' };
}

/**
 * Analyzes a single road segment using transparent, configurable weights.
 * Rule: Missing information must NEVER automatically yield GREEN; insufficient evidence -> UNKNOWN.
 */
export function scoreSegment(
  segment,
  {
    incidents = [],
    osmContext = { available: false, highways: [], safetyFacilities: [] },
    referenceTime = new Date(),
    weights = config.riskWeights,
  }
) {
  const midLat = (segment.startLat + segment.endLat) / 2;
  const midLng = (segment.startLng + segment.endLng) / 2;

  const explanations = [];
  let evidenceDimensions = 0;

  // Deduplicate incidents with identical fingerprints or explicit duplicateOfId
  const seenFingerprints = new Set();
  const nearbyIncidents = [];

  for (const inc of incidents) {
    if (inc.verificationStatus === 'REJECTED') continue;
    if (inc.duplicateOfId) continue;

    const fp = inc.fingerprint || inc.id;
    if (seenFingerprints.has(fp)) continue;

    const dist = haversineDistanceMeters(midLat, midLng, inc.lat, inc.lng);
    if (dist <= 300) {
      seenFingerprints.add(fp);
      nearbyIncidents.push({ ...inc, distanceMeters: dist });
    }
  }

  // 1. Recent verified incidents (<= 30 days)
  let recentVerifiedScore = null;
  const recentVerified = nearbyIncidents.filter((inc) => {
    const ageDays = (referenceTime.getTime() - new Date(inc.approximateTime || inc.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    return inc.verificationStatus === 'VERIFIED' && ageDays >= 0 && ageDays <= 30;
  });

  if (recentVerified.length > 0) {
    evidenceDimensions += 1;
    let raw = 0;
    for (const inc of recentVerified) {
      const ageDays = Math.max(
        0,
        (referenceTime.getTime() - new Date(inc.approximateTime || inc.createdAt).getTime()) / (1000 * 60 * 60 * 24)
      );
      const timeDecay = Math.exp(-ageDays / 14);
      const geoDecay = Math.max(0.2, 1 - inc.distanceMeters / 320);
      const sev = CATEGORY_SEVERITY[inc.category] ?? 0.5;
      raw += sev * timeDecay * geoDecay * 55;
    }
    recentVerifiedScore = Math.min(100, Math.round(raw));
    explanations.push(`${recentVerified.length} verified recent incident(s) within 300m (weighted with time & distance decay).`);
  }

  // 2. Historical & community incident density (older verified + pending unverified at reduced weight)
  let historicalDensityScore = null;
  const olderOrPending = nearbyIncidents.filter((inc) => {
    const ageDays = (referenceTime.getTime() - new Date(inc.approximateTime || inc.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    return inc.verificationStatus === 'PENDING' || ageDays > 30;
  });

  if (olderOrPending.length > 0) {
    evidenceDimensions += 1;
    let raw = 0;
    for (const inc of olderOrPending) {
      const ageDays = Math.max(
        0,
        (referenceTime.getTime() - new Date(inc.approximateTime || inc.createdAt).getTime()) / (1000 * 60 * 60 * 24)
      );
      const verificationMultiplier = inc.verificationStatus === 'VERIFIED' ? 1.0 : 0.4;
      const timeDecay = Math.exp(-ageDays / 60);
      const geoDecay = Math.max(0.15, 1 - inc.distanceMeters / 320);
      const sev = CATEGORY_SEVERITY[inc.category] ?? 0.5;
      raw += sev * verificationMultiplier * timeDecay * geoDecay * 40;
    }
    historicalDensityScore = Math.min(100, Math.round(raw));
    const pendingCount = olderOrPending.filter((i) => i.verificationStatus === 'PENDING').length;
    if (pendingCount > 0) {
      explanations.push(`${pendingCount} unverified community report(s) nearby (discounted until moderated).`);
    }
  }

  // 3 & 4. OSM Infrastructure (streetlights) & road isolation
  let infrastructureScore = null;
  let isolationScore = null;

  if (osmContext?.available && Array.isArray(osmContext.highways) && osmContext.highways.length > 0) {
    const nearbyWays = osmContext.highways.filter(
      (w) => haversineDistanceMeters(midLat, midLng, w.lat, w.lng) <= 250
    );

    if (nearbyWays.length > 0) {
      const litTagged = nearbyWays.filter((w) => w.lit !== null);
      if (litTagged.length > 0) {
        evidenceDimensions += 1;
        const unlitCount = litTagged.filter((w) => w.lit === 'no').length;
        const litCount = litTagged.filter((w) => w.lit === 'yes').length;
        if (unlitCount > litCount) {
          infrastructureScore = 78;
          explanations.push('OpenStreetMap tags indicate unlit road segments nearby.');
        } else if (litCount > 0) {
          infrastructureScore = 22;
          explanations.push('OpenStreetMap tags indicate street lighting is mapped nearby.');
        }
      }

      evidenceDimensions += 1;
      const primaryTypes = new Set(['primary', 'secondary', 'trunk', 'tertiary']);
      const isolatedTypes = new Set(['footway', 'path', 'track', 'service', 'unclassified']);
      const hasPrimary = nearbyWays.some((w) => primaryTypes.has(w.highway));
      const onlyIsolated = nearbyWays.every((w) => isolatedTypes.has(w.highway));

      if (onlyIsolated) {
        isolationScore = 75;
        explanations.push('Segment runs along narrower/isolated road types with lower expected footfall.');
      } else if (hasPrimary) {
        isolationScore = 24;
        explanations.push('Segment is near arterial/main roads.');
      } else {
        isolationScore = 45;
      }
    }
  }

  // 5. Public safety infrastructure (police/hospitals) from OSM
  let publicSafetyScore = null;
  if (osmContext?.available && Array.isArray(osmContext.safetyFacilities)) {
    const nearbySafety = osmContext.safetyFacilities.filter(
      (f) => haversineDistanceMeters(midLat, midLng, f.lat, f.lng) <= 900
    );
    if (nearbySafety.length > 0) {
      evidenceDimensions += 1;
      publicSafetyScore = Math.max(10, 45 - nearbySafety.length * 15);
      explanations.push(`${nearbySafety.length} mapped public safety/medical facility(ies) within 900m.`);
    } else if (osmContext.highways.length > 0) {
      // OSM responded for this bounding box and no police/hospital facilities were found within 900m
      evidenceDimensions += 1;
      publicSafetyScore = 62;
    }
  }

  // 6. Time-of-day adjustment (always computable, but NOT sufficient alone to mark a segment GREEN!)
  const timeRisk = computeTimeOfDayRisk(referenceTime);

  // If no geospatial evidence (neither OSM data nor any local incidents) exists for this segment,
  // explicitly return UNKNOWN instead of fabricating a GREEN score.
  if (evidenceDimensions === 0) {
    return {
      safetyScore: null,
      riskLevel: 'UNKNOWN',
      confidence: 'INSUFFICIENT',
      factorBreakdown: {
        recentVerified: null,
        historicalDensity: null,
        infrastructure: null,
        isolation: null,
        publicSafety: null,
        timeOfDay: timeRisk.score,
        evidenceDimensions: 0,
      },
      explanations: [
        'Insufficient safety data: neither OpenStreetMap lighting/road metadata nor community incident coverage was available for this segment.',
        timeRisk.label,
      ],
    };
  }

  // Compute weighted average over available factors (never assuming missing factors are 0/safe)
  const weightedComponents = [
    { key: 'recentVerified', value: recentVerifiedScore ?? 15, weight: weights.recentVerified, hasDirectEvidence: recentVerifiedScore !== null },
    { key: 'historicalDensity', value: historicalDensityScore ?? 15, weight: weights.historicalDensity, hasDirectEvidence: historicalDensityScore !== null },
    { key: 'infrastructure', value: infrastructureScore, weight: weights.infrastructure, hasDirectEvidence: infrastructureScore !== null },
    { key: 'isolation', value: isolationScore, weight: weights.isolation, hasDirectEvidence: isolationScore !== null },
    { key: 'publicSafety', value: publicSafetyScore, weight: weights.publicSafety, hasDirectEvidence: publicSafetyScore !== null },
    { key: 'timeOfDay', value: timeRisk.score, weight: weights.timeOfDay, hasDirectEvidence: true },
  ];

  // For missing infrastructure/isolation when incidents exist, use neutral unknown baseline (50) or exclude with confidence penalty
  let totalWeight = 0;
  let weightedSum = 0;

  for (const item of weightedComponents) {
    if (item.value === null) {
      // Neutral 50 baseline so missing lighting data never artificially lowers risk to GREEN
      weightedSum += 50 * item.weight;
      totalWeight += item.weight;
    } else {
      weightedSum += item.value * item.weight;
      totalWeight += item.weight;
    }
  }

  const finalScore = Math.min(100, Math.max(0, Math.round(weightedSum / (totalWeight || 1))));
  const riskLevel = classifyRiskScore(finalScore);

  let confidence = 'LOW';
  if (evidenceDimensions >= 4) confidence = 'HIGH';
  else if (evidenceDimensions >= 2) confidence = 'MEDIUM';

  if (explanations.length === 0) {
    explanations.push('Assessed using available map context and time-of-day risk profile.');
  }
  explanations.push(timeRisk.label);

  return {
    safetyScore: finalScore,
    riskLevel,
    confidence,
    factorBreakdown: {
      recentVerified: recentVerifiedScore,
      historicalDensity: historicalDensityScore,
      infrastructure: infrastructureScore,
      isolation: isolationScore,
      publicSafety: publicSafetyScore,
      timeOfDay: timeRisk.score,
      evidenceDimensions,
    },
    explanations,
  };
}

export function analyzeRouteSegments(segments, context) {
  const analyzedSegments = segments.map((seg, index) => {
    const analysis = scoreSegment(seg, context);
    return {
      segmentIndex: index,
      startLat: seg.startLat,
      startLng: seg.startLng,
      endLat: seg.endLat,
      endLng: seg.endLng,
      distanceMeters: seg.distanceMeters,
      ...analysis,
    };
  });

  let highRiskSegments = 0;
  let moderateRiskSegments = 0;
  let lowRiskSegments = 0;
  let unknownRiskSegments = 0;

  let knownDistance = 0;
  let weightedRiskSum = 0;

  for (const seg of analyzedSegments) {
    if (seg.riskLevel === 'RED') highRiskSegments += 1;
    else if (seg.riskLevel === 'YELLOW') moderateRiskSegments += 1;
    else if (seg.riskLevel === 'GREEN') lowRiskSegments += 1;
    else unknownRiskSegments += 1;

    if (seg.safetyScore !== null) {
      knownDistance += seg.distanceMeters;
      weightedRiskSum += seg.safetyScore * seg.distanceMeters;
    }
  }

  const totalSegments = analyzedSegments.length;
  const knownRatio = totalSegments > 0 ? (totalSegments - unknownRiskSegments) / totalSegments : 0;

  const overallScore =
    knownDistance > 0 && knownRatio >= 0.3
      ? Math.round(weightedRiskSum / knownDistance)
      : null;

  const overallRiskLevel = classifyRiskScore(overallScore);

  let confidence = 'INSUFFICIENT';
  if (knownRatio >= 0.75 && analyzedSegments.some((s) => s.confidence === 'HIGH')) {
    confidence = 'HIGH';
  } else if (knownRatio >= 0.5) {
    confidence = 'MEDIUM';
  } else if (knownRatio > 0) {
    confidence = 'LOW';
  }

  const reasons = [];
  if (highRiskSegments > 0) {
    reasons.push(`${highRiskSegments} high-risk (RED) segment(s) detected along this route.`);
  }
  if (moderateRiskSegments > 0) {
    reasons.push(`${moderateRiskSegments} moderate-risk (YELLOW) segment(s) detected.`);
  }
  if (lowRiskSegments > 0) {
    reasons.push(`${lowRiskSegments} lower-indicated-risk (GREEN) segment(s) based on available evidence.`);
  }
  if (unknownRiskSegments > 0) {
    reasons.push(
      `${unknownRiskSegments} segment(s) have insufficient safety data (UNKNOWN); exercise standard caution where data coverage is missing.`
    );
  }
  if (!context.osmContext?.available) {
    reasons.push('Streetlight and OSM road metadata could not be retrieved for parts of this route.');
  }

  return {
    segments: analyzedSegments,
    summary: {
      safetyScore: overallScore,
      riskLevel: overallRiskLevel,
      confidence,
      highRiskSegments,
      moderateRiskSegments,
      lowRiskSegments,
      unknownRiskSegments,
      reasons,
    },
  };
}

/**
 * Recommends the best route balancing safety (70%) and travel duration (30%),
 * never blindly picking the shortest route.
 */
export function selectRecommendedRoute(analyzedRoutes) {
  if (!analyzedRoutes.length) return [];

  const maxDuration = Math.max(...analyzedRoutes.map((r) => r.durationSeconds || 1), 1);

  const scored = analyzedRoutes.map((route, idx) => {
    // Unknown safety scores receive a conservative 55 baseline during comparison
    const effectiveRisk = route.safetyScore !== null ? route.safetyScore : 55;
    const durationPenalty = ((route.durationSeconds || 0) / maxDuration) * 100;
    const compositePenalty = 0.7 * effectiveRisk + 0.3 * durationPenalty;
    return { idx, compositePenalty };
  });

  scored.sort((a, b) => a.compositePenalty - b.compositePenalty);
  const bestIdx = scored[0].idx;

  return analyzedRoutes.map((route, idx) => ({
    ...route,
    isRecommended: idx === bestIdx,
  }));
}
