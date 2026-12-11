import { PrismaClient } from '@prisma/client';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ path: '../.env' });
dotenv.config();

const prisma = new PrismaClient();

function makeFingerprint(category, lat, lng) {
  const latBucket = Math.round(lat * 1000) / 1000;
  const lngBucket = Math.round(lng * 1000) / 1000;
  return crypto
    .createHash('sha256')
    .update(`${category}:${latBucket}:${lngBucket}:demo`)
    .digest('hex')
    .slice(0, 24);
}

async function main() {
  const enableDemoSeed = process.env.ENABLE_DEMO_SEED === 'true' && process.env.NODE_ENV !== 'production';

  if (!enableDemoSeed) {
    console.log('Seed skipped: ENABLE_DEMO_SEED is not "true" (or NODE_ENV=production).');
    console.log('No demo incidents were inserted into the database.');
    return;
  }

  console.log('Seeding clearly-labelled DEMO safety incidents (isDemo: true)...');

  const now = Date.now();
  const demoIncidents = [
    {
      category: 'POOR_STREET_LIGHTING',
      locationLabel: 'Demo Zone — Unlit Service Lane, Sector A',
      lat: 17.3845,
      lng: 78.487,
      approximateTime: new Date(now - 2 * 24 * 60 * 60 * 1000),
      description: '[DEMO SEED] Multiple streetlights reported non-functional after 9 PM.',
      verificationStatus: 'VERIFIED',
      isDemo: true,
    },
    {
      category: 'HARASSMENT',
      locationLabel: 'Demo Zone — Transit Junction Underpass',
      lat: 17.3854,
      lng: 78.4862,
      approximateTime: new Date(now - 1 * 24 * 60 * 60 * 1000),
      description: '[DEMO SEED] Verbal harassment near bus bay during late evening.',
      verificationStatus: 'VERIFIED',
      isDemo: true,
    },
    {
      category: 'SUSPICIOUS_ACTIVITY',
      locationLabel: 'Demo Zone — Empty Commercial Lot',
      lat: 17.3863,
      lng: 78.4851,
      approximateTime: new Date(now - 4 * 24 * 60 * 60 * 1000),
      description: '[DEMO SEED] Unmonitored loitering reported near closed storefront.',
      verificationStatus: 'PENDING',
      isDemo: true,
    },
    {
      category: 'UNSAFE_ISOLATED_ROAD',
      locationLabel: 'Demo Zone — Bypass Perimeter Road',
      lat: 17.3832,
      lng: 78.4892,
      approximateTime: new Date(now - 6 * 24 * 60 * 60 * 1000),
      description: '[DEMO SEED] Low pedestrian presence and limited visibility at night.',
      verificationStatus: 'VERIFIED',
      isDemo: true,
    },
  ];

  for (const inc of demoIncidents) {
    const fingerprint = makeFingerprint(inc.category, inc.lat, inc.lng);
    const existing = await prisma.safetyIncident.findFirst({
      where: { fingerprint, isDemo: true },
    });
    if (!existing) {
      await prisma.safetyIncident.create({
        data: {
          ...inc,
          fingerprint,
          reportPrivacyAnonymous: true,
        },
      });
    }
  }

  console.log('Demo seed completed (all seeded records marked isDemo=true).');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
