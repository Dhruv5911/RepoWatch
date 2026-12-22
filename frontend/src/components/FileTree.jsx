import { useMemo, useState } from 'react'
import { ChevronRight, File, Folder, FolderOpen } from 'lucide-react'
import { formatBytes } from '../lib/format'

function buildTree(files) {
  const root = { name: '', path: '', children: new Map(), files: [] }
  for (const f of files) {
    const parts = f.path.split('/')
    let node = root
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i]
      if (!node.children.has(p)) {
        node.children.set(p, { name: p, path: parts.slice(0, i + 1).join('/'), children: new Map(), files: [] })
      }
      node = node.children.get(p)
    }
    node.files.push({ ...f, name: parts[parts.length - 1] })
  }
  return root
}

function collectAnalyzable(node, out = []) {
  for (const f of node.files) if (f.analyzable) out.push(f.path)
  for (const c of node.children.values()) collectAnalyzable(c, out)
  return out
}

const SKIP_LABELS = {
  binary: 'binary',
  sensitive: 'sensitive — never sent',
  too_large: 'too large',
  vendored: 'vendored',
  unsupported: 'unsupported',
}

function Checkbox({ checked, indeterminate, disabled, onChange, label }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      className="size-3.5 rounded accent-[#3d7eff] cursor-pointer disabled:cursor-not-allowed"
      checked={checked}
      disabled={disabled}
      ref={(el) => el && (el.indeterminate = Boolean(indeterminate))}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
    />
  )
}

function DirNode({ node, depth, selected, toggleMany, selectable, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen)
  const analyzable = useMemo(() => collectAnalyzable(node), [node])
  const selCount = analyzable.filter((p) => selected.has(p)).length
  const all = analyzable.length > 0 && selCount === analyzable.length
  const some = selCount > 0 && !all
  const dirs = [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name))
  const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div>
      <div
        className="flex items-center gap-2 h-7 pr-2 rounded-md hover:bg-ink-700/50 cursor-pointer select-none"
        style={{ paddingLeft: depth * 16 + 6 }}
        onClick={() => setOpen((o) => !o)}
      >
        <ChevronRight size={14} className={`text-fg-3 transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
        {selectable && (
          <Checkbox
            label={`Select ${node.path}`}
            checked={all}
            indeterminate={some}
            disabled={analyzable.length === 0}
            onChange={() => toggleMany(analyzable, !all)}
          />
        )}
        {open ? (
          <FolderOpen size={14} className="text-fg-3" strokeWidth={1.5} />
        ) : (
          <Folder size={14} className="text-fg-3" strokeWidth={1.5} />
        )}
        <span className="text-[13px] text-fg truncate">{node.name}</span>
        <span className="ml-auto text-[11px] text-fg-3 tabular-nums">
          {selectable && selCount > 0 ? `${selCount}/` : ''}
          {analyzable.length}
        </span>
      </div>
      {open && (
        <div>
          {dirs.map((d) => (
            <DirNode
              key={d.path}
              node={d}
              depth={depth + 1}
              selected={selected}
              toggleMany={toggleMany}
              selectable={selectable}
              defaultOpen={false}
            />
          ))}
          {files.map((f) => (
            <FileNode key={f.path} file={f} depth={depth + 1} selected={selected} toggleMany={toggleMany} selectable={selectable} />
          ))}
        </div>
      )}
    </div>
  )
}

function FileNode({ file, depth, selected, toggleMany, selectable }) {
  const disabled = !file.analyzable
  const on = selected.has(file.path)
  return (
    <label
      className={`flex items-center gap-2 h-7 pr-2 rounded-md ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'hover:bg-ink-700/50 cursor-pointer'
      }`}
      style={{ paddingLeft: depth * 16 + 6 + 20 }}
      title={disabled ? `Skipped: ${SKIP_LABELS[file.skip_reason] || file.skip_reason || 'not analyzable'}` : file.path}
    >
      {selectable && (
        <Checkbox
          label={`Select ${file.path}`}
          checked={on}
          disabled={disabled}
          onChange={() => toggleMany([file.path], !on)}
        />
      )}
      <File size={14} className="text-fg-3 shrink-0" strokeWidth={1.5} />
      <span className={`text-[13px] font-mono truncate ${on ? 'text-fg' : 'text-fg-2'}`}>{file.name}</span>
      <span className="ml-auto flex items-center gap-2 shrink-0 text-[11px] text-fg-3">
        {disabled ? (
          <span className="font-mono text-[11px] text-fg-3">{SKIP_LABELS[file.skip_reason] || file.skip_reason || 'skipped'}</span>
        ) : (
          <>
            {file.language && <span>{file.language}</span>}
            <span className="tabular-nums">{formatBytes(file.size)}</span>
          </>
        )}
      </span>
    </label>
  )
}

/**
 * Collapsible file tree with checkboxes.
 * `selected` is a Set of paths; `onChange(newSet)`.
 */
export default function FileTree({ files, selected, onChange, selectable = true }) {
  const tree = useMemo(() => buildTree(files || []), [files])
  const toggleMany = (paths, value) => {
    const next = new Set(selected)
    for (const p of paths) {
      if (value) next.add(p)
      else next.delete(p)
    }
    onChange?.(next)
  }
  const dirs = [...tree.children.values()].sort((a, b) => a.name.localeCompare(b.name))
  const rootFiles = [...tree.files].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="py-1">
      {dirs.map((d) => (
        <DirNode
          key={d.path}
          node={d}
          depth={0}
          selected={selected}
          toggleMany={toggleMany}
          selectable={selectable}
          defaultOpen={dirs.length <= 3}
        />
      ))}
      {rootFiles.map((f) => (
        <FileNode key={f.path} file={f} depth={0} selected={selected} toggleMany={toggleMany} selectable={selectable} />
      ))}
    </div>
  )
}
