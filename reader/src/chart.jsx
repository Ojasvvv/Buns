import React, { useState, useRef, useContext, useEffect } from 'react'
import { init, use } from 'echarts/core'
import { BarChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent, AriaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { Theme, Table } from './widgets'
use([
  CanvasRenderer,
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  AriaComponent,
])
export default function Chart({ kind, title, unit = '', labels, series, xLabel = '', yLabel = '' }) {
  const mode = useContext(Theme),
    ref = useRef(),
    [error, fail] = useState(false)
  useEffect(() => {
    let chart, watch
    try {
      const dark = mode === 'dark',
        ink = dark ? '#d9e1ed' : '#384558',
        grid = dark ? '#39404a' : '#dce3e9',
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
        color: dark
          ? ['#74c7ff', '#76d7ad', '#ffc170', '#c7adff', '#ff9696']
          : ['#156fa9', '#168069', '#b65319', '#824dbe', '#c33c5c'],
        textStyle: { fontFamily: 'Noto Sans', color: ink },
        aria: { enabled: true },
        grid: { left: 52, right: 25, top: 58, bottom: 58, containLabel: true },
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
          radius: '59%',
          center: ['50%', '55%'],
          barWidth: kind === 'histogram' ? '98%' : undefined,
          areaStyle: kind === 'area' ? { opacity: 0.18 } : undefined,
          label: pie ? { color: ink, overflow: 'truncate', width: 75 } : undefined,
          data: s.values.map((v, i) =>
            pie ? { name: String(labels[i]), value: v } : xy ? [labels[i], v] : v,
          ),
        })),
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
    <figure>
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
      <details open={error}>
        <summary>
          {error ? 'Chart unavailable · ' : ''}Data table {unit && '(' + unit + ')'}
        </summary>
        <Table
          columns={[xLabel || 'Category', ...series.map((s) => s.name)]}
          rows={labels.map((x, i) => [x, ...series.map((s) => s.values[i])])}
        />
      </details>
    </figure>
  )
}
