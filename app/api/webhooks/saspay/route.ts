import type { NextRequest } from 'next/server';
import { handlePublicPost } from '@/lib/server/public-handlers';
import { json } from '@/lib/server/security';

// Route webhook SasPay dédiée.
//
// Pourquoi une route dédiée alors que /api/[...segments] gère déjà le webhook ?
// Next.js génère automatiquement une redirection 308 pour les URLs d'API avec
// barre oblique finale ("/api/webhooks/saspay/" -> "/api/webhooks/saspay"),
// AVANT d'atteindre le routeur catch-all. Un validateur de webhook strict
// refuse l'endpoint sur une redirection. Cette route statique — prioritaire
// sur le catch-all dans le routage Next.js — répond directement sur les deux
// formes d'URL, sans redirection. Le traitement reste celui de
// handlePublicPost (vérification HMAC incluse pour les vrais événements).

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const SEGMENTS = ['webhooks', 'saspay'];

export function GET() {
  return json({ ok: true });
}

export function HEAD() {
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

export function POST(request: NextRequest) {
  return handlePublicPost(request, SEGMENTS);
}
