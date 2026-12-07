import { put } from '@vercel/blob'

const json = (res, status, body) => {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').send(JSON.stringify(body))
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' })

  const cronSecret = process.env.CRON_SECRET
  const syncSecret = process.env.DAWAHISAB_BACKUP_SYNC_SECRET
  const auth = req.headers.authorization || ''
  if (!cronSecret || !syncSecret || auth !== `Bearer ${cronSecret}`) {
    return json(res, 401, { error: 'Unauthorized' })
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey || !process.env.BLOB_READ_WRITE_TOKEN) {
    return json(res, 503, { error: 'Backup service is not configured' })
  }

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_latest_dawahisab_backup_for_external_sync`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_secret: syncSecret })
    })
    if (!response.ok) {
      const detail = await response.text()
      throw new Error(`Archive retrieval failed (${response.status}): ${detail.slice(0, 300)}`)
    }

    const archive = await response.json()
    if (!archive?.payload || archive?.format !== 'DawaHisabProBackup' || !archive?.archive_id) {
      return json(res, 404, { error: 'No valid archive is available yet' })
    }

    const date = new Date(archive.created_at).toISOString().slice(0, 10)
    const pathname = `dawahisab/backups/${date}/archive-${archive.archive_id}.json`
    const blob = await put(pathname, JSON.stringify(archive.payload), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
      cacheControlMaxAge: 60
    })

    return json(res, 200, {
      ok: true,
      archive_id: archive.archive_id,
      created_at: archive.created_at,
      row_count: archive.row_count,
      pathname: blob.pathname,
      storage: 'private-vercel-blob'
    })
  } catch (error) {
    console.error('Independent backup upload failed:', error)
    return json(res, 500, { error: 'Independent backup upload failed' })
  }
}