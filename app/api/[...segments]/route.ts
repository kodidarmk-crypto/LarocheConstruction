import type { NextRequest } from 'next/server';
import { handleAdminDelete, handleAdminGet, handleAdminPost, handleAdminPut } from '@/lib/server/admin-handlers';
import { handlePublicGet, handlePublicPost } from '@/lib/server/public-handlers';
import { errorJson, json, sameOrigin } from '@/lib/server/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type RouteContext = { params: Promise<{ segments: string[] }> };

async function route(request: NextRequest, context: RouteContext, method: 'GET' | 'POST' | 'PUT' | 'DELETE') {
  try {
    const { segments } = await context.params;
    if (!segments?.length) return errorJson('Route introuvable.', 404);
    // SasPay peut valider l'URL avec ou sans barre oblique finale : normaliser
    // "saspay/" en "saspay" pour éviter la redirection 308 de Next.js, que
    // beaucoup de validateurs de webhook refusent.
    if (segments[segments.length - 1] === '') segments.pop();
    if (!segments?.length) return errorJson('Route introuvable.', 404);
    const isSaspayWebhook = method === 'POST' && segments.length === 2 && segments[0] === 'webhooks' && segments[1] === 'saspay';
    if (method !== 'GET' && !isSaspayWebhook && !sameOrigin(request)) return errorJson('Origine de requête refusée.', 403);
    const isAdmin = segments[0] === 'admin';
        // Vérification d'accessibilité du webhook : ne traite aucune donnée, la signature reste exigée en POST.
    if (method === 'GET' && segments.length === 2 && segments[0] === 'webhooks' && segments[1] === 'saspay') return json({ ok: true });
    if (method === 'GET') return isAdmin ? handleAdminGet(request, segments.slice(1)) : handlePublicGet(request, segments);
    if (method === 'POST') return isAdmin ? handleAdminPost(request, segments.slice(1)) : handlePublicPost(request, segments);
    if (method === 'PUT') return isAdmin ? handleAdminPut(request, segments.slice(1)) : errorJson('Route introuvable.', 404);
    if (method === 'DELETE') return isAdmin ? handleAdminDelete(request, segments.slice(1)) : errorJson('Route introuvable.', 404);
    return errorJson('Méthode non autorisée.', 405);
  } catch {
    return errorJson('Erreur interne. Réessayez plus tard.', 500);
  }
}

export const GET = (request: NextRequest, context: RouteContext) => route(request, context, 'GET');
export const POST = (request: NextRequest, context: RouteContext) => route(request, context, 'POST');
export const PUT = (request: NextRequest, context: RouteContext) => route(request, context, 'PUT');
export const DELETE = (request: NextRequest, context: RouteContext) => route(request, context, 'DELETE');
