import { supabase } from './supabase'
import type { Attachment } from './types'

export const BUCKET = 'attachments'
export const MAX_SIZE = 20 * 1024 * 1024

// Jeton inséré dans la description pour une image collée : ![nom](att:uuid)
export const INLINE_RE = /!\[([^\]]*)\]\(att:([0-9a-f-]{36})\)/g
export const inlineToken = (id: string, name: string) => `![${name.replace(/[[\]]/g, '')}](att:${id})`

export function inlineIds(text: string) {
  return new Set(Array.from(text.matchAll(INLINE_RE), (m) => m[2]!))
}

function safeName(name: string) {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80) || 'fichier'
}

export function pastedFileName(file: File) {
  if (file.name && file.name !== 'image.png') return file.name
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')
  return `capture-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${ext}`
}

export async function uploadAttachment(taskId: string, file: File, opts: { id?: string; inline?: boolean; name?: string } = {}) {
  if (file.size > MAX_SIZE) throw new Error(`« ${file.name} » dépasse 20 Mo`)
  const id = opts.id ?? crypto.randomUUID()
  const name = opts.name ?? file.name
  const path = `${taskId}/${id}-${safeName(name)}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined })
  if (error) throw new Error(error.message)
  const { data: u } = await supabase.auth.getUser()
  const { data, error: e2 } = await supabase
    .from('task_attachments')
    .insert({ id, task_id: taskId, path, name, mime: file.type || null, size: file.size, inline: !!opts.inline, uploaded_by: u.user?.id })
    .select()
    .single()
  if (e2) {
    await supabase.storage.from(BUCKET).remove([path])
    throw new Error(e2.message)
  }
  return data as Attachment
}

export async function signedUrls(list: Attachment[]) {
  if (!list.length) return {} as Record<string, string>
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list.map((a) => a.path), 3600)
  const out: Record<string, string> = {}
  data?.forEach((d, i) => {
    if (d.signedUrl) out[list[i]!.id] = d.signedUrl
  })
  return out
}

export async function deleteAttachment(a: Attachment) {
  await supabase.storage.from(BUCKET).remove([a.path])
  const { error } = await supabase.from('task_attachments').delete().eq('id', a.id)
  if (error) throw new Error(error.message)
}

export async function deleteTaskFiles(taskId: string) {
  const { data } = await supabase.from('task_attachments').select('path').eq('task_id', taskId)
  if (data?.length) await supabase.storage.from(BUCKET).remove(data.map((d) => d.path))
}

export function formatSize(n: number | null) {
  if (!n) return ''
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`
  return `${(n / 1024 / 1024).toFixed(1)} Mo`
}
