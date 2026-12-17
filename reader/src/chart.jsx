import React, { useState, useRef, useContext, useEffect } from 'react'
import { init, use } from 'echarts/core'
import { SankeyChart, BarChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent, AriaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { Theme, Table, Inspector } from './widgets'
use([
  CanvasRenderer,
  SankeyChart,
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  AriaComponent,
])
export default function Chart({ links, kind, title, unit = '', labels, series, xLabel = '', yLabel = '' }) {
  if (links) return <Flow links={links} title={title} unit={unit} />
  return <Plot {...{ kind, title, unit, labels, series, xLabel, yLabel }} />
}
function Plot({ kind, title, unit, labels, series, xLabel, yLabel }) {
  const [cursor, point] = useState(0)
  const mode = useContext(Theme),
    ref = useRef(),
    [error, fail] = useState(false)
  useEffect(() => {
    let chart, watch
    try {
      const { ink, grid, colors, paper } = palette(mode),
        pie = kind === 'pie',
        xy = ['scatter', 'time'].includes(kind)
      chart = init(ref.current, null, { renderer: 'canvas' })
      const axis = {
        nameTextStyle: { color: ink },
        axisLabel: { color: ink, hideOverlap: true },
        axisLine: { lineStyle: { color: ink } },
        splitLine: { lineStyle: { color: grid } },
        nameLocation: 'middle',
      }
      chart.setOption({
        animation: false,
        color: colors,
        textStyle: { fontFamily: 'Noto Sans', color: ink },
        aria: { enabled: true },
        grid: { left: 52, right: 25, top: 42, bottom: 58, containLabel: true },
        legend: {
          top: 6,
          type: 'scroll',
          textStyle: { color: ink },
          pageTextStyle: { color: ink },
          pageIconColor: ink,
        },
        tooltip: {
          show: true,
          renderMode: 'richText',
          confine: true,
          trigger: xy || pie ? 'item' : 'axis',
          valueFormatter: (x) => x + ' ' + unit,
        },
        ...(!pie && {
          xAxis: {
            ...axis,
            name: xLabel,
            nameGap: 32,
            type: xy ? (kind === 'time' ? 'time' : 'value') : 'category',
            data: xy ? undefined : labels,
          },
          yAxis: { ...axis, name: yLabel + (unit ? ' (' + unit + ')' : ''), nameGap: 42, type: 'value' },
        }),
        series: series.map((s) => ({
          name: s.name,
          type: pie
            ? 'pie'
            : kind === 'scatter'
              ? 'scatter'
              : ['line', 'area', 'time'].includes(kind)
                ? 'line'
                : 'bar',
          lineStyle: { width: 3 },
          symbol: 'circle',
          symbolSize: kind === 'scatter' ? 10 : 7,
          itemStyle: pie
            ? { borderColor: paper, borderWidth: 3, borderRadius: 4 }
            : ['bar', 'comparison'].includes(kind)
              ? { borderRadius: [5, 5, 0, 0] }
              : undefined,
          radius: ['33%', '61%'],
          center: ['50%', '55%'],
          barWidth: kind === 'histogram' ? '98%' : undefined,
          areaStyle: kind === 'area' ? { opacity: 0.24 } : undefined,
          label: pie ? { color: ink, overflow: 'truncate', width: 75 } : undefined,
          data: s.values.map((v, i) =>
            pie ? { name: String(labels[i]), value: v } : xy ? [labels[i], v] : v,
          ),
        })),
      })
      chart.on('mouseover', (e) => {
        if (Number.isInteger(e.dataIndex)) point(e.dataIndex)
      })
      chart.on('updateAxisPointer', (e) => {
        const i = e.axesInfo?.[0]?.value
        if (!xy && Number.isInteger(i) && i >= 0 && i < labels.length) point(i)
      })
      watch = new ResizeObserver(() => chart.resize())
      watch.observe(ref.current)
    } catch {
      fail(true)
    }
    return () => {
      watch?.disconnect()
      chart?.dispose()
    }
  }, [mode, labels, series])
  return (
    <figure className="plot">
      <div className="readout">
        <select aria-label="Inspect chart values" value={cursor} onChange={(e) => point(+e.target.value)}>
          {labels.map((x, i) => (
            <option key={i} value={i}>
              {x}
            </option>
          ))}
        </select>
        {series.map((s, i) => (
          <span key={i} style={{ '--tone': palette(mode).colors[(kind === 'pie' ? cursor : i) % 5] }}>
            {s.name}{' '}
            <b>
              {s.values[cursor]} {unit}
            </b>
          </span>
        ))}
      </div>
      {!error && (
        <div
          ref={ref}
          className="chart"
          role="img"
          aria-label={
            (title || kind) +
            ' · ' +
            series.map((s) => s.name).join(', ') +
            ' ' +
            unit +
            '. Values in table below.'
          }
        />
      )}
      <Inspector
        open={error}
        label={error ? 'Chart values' : 'View data'}
        count={labels.length + ' rows' + (unit ? ' · ' + unit : '')}
      >
        <Table
          columns={[xLabel || 'Category', ...series.map((s) => s.name)]}
          rows={labels.map((x, i) => [x, ...series.map((s) => s.values[i])])}
        />
      </Inspector>
    </figure>
  )
}
function palette(mode) {
  return mode === 'dark'
    ? {
        ink: '#e1d6c6',
        grid: '#49423e',
        paper: '#1d1b1a',
        colors: ['#ff997d', '#9fd9b4', '#ebc267', '#d1a4e8', '#f1dacf'],
      }
    : {
        ink: '#433c34',
        grid: '#e0d9cd',
        paper: '#fffaf1',
        colors: ['#ab3d22', '#187055', '#966114', '#804396', '#5f4e42'],
      }
}
function Flow({ links, title, unit }) {
  const mode = useContext(Theme),
    ref = useRef()
  const [error, fail] = useState(false)
  const [selected, set] = useState(0)
  useEffect(() => {
    const el = ref.current
    let chart, observer
    try {
      const { ink, colors } = palette(mode)
      const nodes = [...new Set(links.flatMap((l) => [l.from, l.to]))]
      chart = init(el)
      chart.setOption({
        animation: false,
        color: colors,
        series: [
          {
            type: 'sankey',
            nodeAlign: 'left',
            left: 12,
            right: 12,
            top: 20,
            bottom: 14,
            nodeGap: 15,
            nodeWidth: 12,
            draggable: false,
            data: nodes.map((name, i) => ({
              name,
              itemStyle: { color: colors[i % 5] },
              label: { position: links.some((l) => l.from === name) ? 'right' : 'left' },
            })),
            links: links.map(({ from, to, value }) => ({ source: from, target: to, value })),
            emphasis: { focus: 'adjacency', lineStyle: { opacity: 0.77 } },
            lineStyle: { color: 'gradient', opacity: 0.4, curveness: 0.48 },
            label: {
              color: ink,
              fontFamily: 'Noto Sans',
              fontWeight: 600,
              width: Math.min(134, el.clientWidth / 3),
              overflow: 'truncate',
              textBorderColor: palette(mode).paper,
              textBorderWidth: 3,
            },
          },
        ],
      })
      chart.on('mouseover', (e) => {
        if (e.dataType === 'edge') set(e.dataIndex)
      })
      observer = new ResizeObserver(() => chart.resize())
      observer.observe(el)
    } catch {
      fail(true)
    }
    return () => {
      observer?.disconnect()
      chart?.dispose()
    }
  }, [links, mode])
  const link = links[selected] || links[0]
  return (
    <figure className="flow">
      <div className="heatRead">
        <select aria-label="Inspect flow" value={selected} onChange={(e) => set(+e.target.value)}>
          {links.map((l, i) => (
            <option key={i} value={i}>
              {l.from} → {l.to}
            </option>
          ))}
        </select>
        <strong>
          {link.value} {unit}
        </strong>
      </div>
      {!error && (
        <div
          ref={ref}
          className="river"
          style={{ height: Math.min(650, Math.max(210, links.length * 34)) }}
          role="img"
          aria-label={title || 'Flow quantities'}
        />
      )}
      <Inspector open={error} label="View flow data" count={links.length + ' flows'}>
        <Table columns={['From', 'To', unit || 'Value']} rows={links.map((l) => [l.from, l.to, l.value])} />
      </Inspector>
    </figure>
  )
}
