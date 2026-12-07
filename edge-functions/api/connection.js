export function onRequestGet({ request }) {
  const edge = request.eo;
  const tls = edge?.tls;

  return new Response(JSON.stringify({
    source: edge ? 'edgeone' : 'server',
    httpProtocol: edge?.httpProtocol || request.version || null,
    tlsVersion: tls?.version || null,
    cipherSuite: tls?.cipher || null,
  }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}
