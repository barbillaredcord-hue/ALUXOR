// The legacy history was a single unscoped Blob. It cannot authorize a
// caller or determine which records belong to their workspace.
// Keep the historical Blob intact for a separately authorized migration.
module.exports = async function handler(_req, res) {
  res.statusCode = 410;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({
    error: 'Historial anterior retirado. Usa el historial de tu taller.',
  }));
};
