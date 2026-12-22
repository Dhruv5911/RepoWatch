export const tooltipStyle = {
  contentStyle: {
    background: '#11141c',
    border: '1px solid rgba(238,240,245,0.12)',
    borderRadius: 8,
    fontSize: 12,
    color: '#eef0f5',
    padding: '8px 10px',
  },
  labelStyle: { color: '#a3a9b8', marginBottom: 4 },
  itemStyle: { color: '#eef0f5', padding: 0 },
  cursor: { fill: 'rgba(238,240,245,0.04)' },
}

export const axisProps = {
  stroke: '#7a8296',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
}

export const gridProps = {
  stroke: 'rgba(238,240,245,0.06)',
  vertical: false,
}

export function ChartCard({ title, description, children, className = '', aside }) {
  return (
    <div className={`card p-5 ${className}`}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-[14px] font-medium">{title}</h3>
          {description && <p className="mt-0.5 text-[12px] text-fg-3">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </div>
  )
}

export function ChartEmpty({ height = 240, label = 'No data yet' }) {
  return (
    <div className="grid place-items-center text-[12px] text-fg-3 rounded-lg border border-dashed border-line" style={{ height }}>
      {label}
    </div>
  )
}
