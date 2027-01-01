import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { shortInstitutionLabel } from '../lib/reportChartUtils'
import type {
  CoverageItem,
  PairedBarItem,
  TrendPoint,
} from '../components/ReportsCharts'
export type ReportPdfKpi = {
  label: string
  value: string
  sublabel?: string
}

export type ReportPdfPayload = {
  title: string
  subtitle: string
  yearScopeLabel: string
  generatedAt?: string
  filename?: string
  orientation?: 'landscape' | 'portrait'
  includeSections: {
    kpis: boolean
    charts: boolean
    comparisonTable: boolean
  }
  kpis: ReportPdfKpi[]
  pairedBars: PairedBarItem[]
  trendData: TrendPoint[]
  coverage: CoverageItem[]
  tableHeaders: string[]
  /** ALWAYS pass the FULL sorted rows here (never the truncated on-screen slice). */
  tableRows: (string | number)[][]
}

const PALETTE = {
  navy: [11, 19, 36] as [number, number, number], // #0b1324
  blue: [29, 78, 216] as [number, number, number], // #1d4ed8
  teal: [13, 148, 136] as [number, number, number], // #0d9488
  slate: [100, 116, 139] as [number, number, number], // #64748b
  ink: [15, 23, 42] as [number, number, number], // #0f172a
  surface: [244, 247, 251] as [number, number, number], // #f4f7fb
  border: [203, 213, 225] as [number, number, number], // #cbd5e1
  softBlue: [219, 234, 254] as [number, number, number], // #dbeafe
  white: [255, 255, 255] as [number, number, number],
}

function getLastTableFinalY(doc: jsPDF, fallback: number): number {
  const maybeDoc = doc as unknown as { lastAutoTable?: { finalY?: number } }
  return maybeDoc.lastAutoTable?.finalY ?? fallback
}

function drawPairedBarsVector(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  items: PairedBarItem[]
) {
  const subset = [...items]
    .sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary))
    .slice(0, 10)

  doc.setDrawColor(...PALETTE.border)
  doc.setFillColor(...PALETTE.white)
  doc.roundedRect(x, y, w, h, 2, 2, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...PALETTE.ink)
  doc.text('Enrolled vs. Graduates by Institution', x + 4, y + 6.5)

  if (subset.length === 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...PALETTE.slate)
    doc.text('No institution data available.', x + 4, y + h / 2)
    return
  }

  // Mini legend
  doc.setFillColor(...PALETTE.blue)
  doc.rect(x + w - 46, y + 3.8, 2.8, 2.8, 'F')
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(...PALETTE.slate)
  doc.text('Enrolled', x + w - 42, y + 6.2)
  doc.setFillColor(...PALETTE.teal)
  doc.rect(x + w - 24, y + 3.8, 2.8, 2.8, 'F')
  doc.text('Graduates', x + w - 20, y + 6.2)

  const chartX = x + 11
  const chartY = y + 12
  const chartW = w - 15
  const chartH = h - 22
  const maxVal = Math.max(1, ...subset.map((d) => Math.max(d.primary, d.secondary)))
  const base = chartY + chartH

  // Horizontal guide lines
  for (let i = 0; i <= 4; i++) {
    const gy = chartY + (chartH / 4) * i
    doc.setDrawColor(...PALETTE.surface)
    doc.setLineWidth(0.3)
    doc.line(chartX, gy, chartX + chartW, gy)
    doc.setFontSize(6.5)
    doc.setTextColor(...PALETTE.slate)
    const tickLabel = Math.round(maxVal * (1 - i / 4))
    doc.text(String(tickLabel), chartX - 2, gy + 1.2, { align: 'right' })
  }

  const slotW = chartW / subset.length
  const barW = Math.min(4.2, Math.max(1.8, slotW * 0.28))
  const gap = 0.8

  subset.forEach((item, idx) => {
    const sx = chartX + idx * slotW + (slotW - (barW * 2 + gap)) / 2
    const h1 = (item.primary / maxVal) * chartH
    const h2 = (item.secondary / maxVal) * chartH
    if (h1 > 0) {
      doc.setFillColor(...PALETTE.blue)
      doc.rect(sx, base - h1, barW, h1, 'F')
    }
    if (h2 > 0) {
      doc.setFillColor(...PALETTE.teal)
      doc.rect(sx + barW + gap, base - h2, barW, h2, 'F')
    }
    doc.setFontSize(6.5)
    doc.setTextColor(...PALETTE.slate)
    const lbl = item.shortLabel ?? shortInstitutionLabel(item.fullName)
    doc.text(lbl, chartX + idx * slotW + slotW / 2, base + 4, { align: 'center' })
  })

  if (items.length > subset.length) {
    doc.setFontSize(6.3)
    doc.setTextColor(...PALETTE.slate)
    doc.text(
      `Top ${subset.length} of ${items.length} shown in chart; all ${items.length} rows appear in the table.`,
      x + 4,
      y + h - 2.2
    )
  }
}

function drawCoverageVector(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  items: CoverageItem[]
) {
  doc.setDrawColor(...PALETTE.border)
  doc.setFillColor(...PALETTE.white)
  doc.roundedRect(x, y, w, h, 2, 2, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...PALETTE.ink)
  doc.text('Profile & Data Coverage', x + 4, y + 6.5)

  const startY = y + 13
  const stepY = items.length > 0 ? Math.min(11, (h - 17) / items.length) : 10
  const barW = w - 8

  items.forEach((item, idx) => {
    const ry = startY + idx * stepY
    const pct = item.total > 0 ? item.count / item.total : 0

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.3)
    doc.setTextColor(...PALETTE.ink)
    doc.text(item.label, x + 4, ry)

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...PALETTE.slate)
    doc.text(`${item.count}/${item.total} (${Math.round(pct * 100)}%)`, x + w - 4, ry, {
      align: 'right',
    })

    doc.setFillColor(...PALETTE.surface)
    doc.roundedRect(x + 4, ry + 1.5, barW, 2.8, 1, 1, 'F')
    if (pct > 0) {
      doc.setFillColor(...(pct >= 0.75 ? PALETTE.teal : PALETTE.blue))
      doc.roundedRect(x + 4, ry + 1.5, Math.max(1.5, barW * pct), 2.8, 1, 1, 'F')
    }
  })
}

export function exportReportPdf(payload: ReportPdfPayload): void {
  const orientation = payload.orientation ?? 'landscape'
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 12
  const contentW = pageW - margin * 2

  // Brand Header Band
  doc.setFillColor(...PALETTE.navy)
  doc.rect(0, 0, pageW, 22, 'F')

  doc.setFillColor(...PALETTE.blue)
  doc.rect(0, 22, pageW, 1.3, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.setTextColor(...PALETTE.softBlue)
  doc.text('AWTEA · AFRICA WESLEYAN THEOLOGICAL EDUCATION ASSOCIATION', margin, 8)

  doc.setFontSize(14)
  doc.setTextColor(...PALETTE.white)
  doc.text(payload.title, margin, 15.2)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  doc.setTextColor(...PALETTE.softBlue)
  const timestamp = payload.generatedAt ?? new Date().toLocaleString()
  doc.text(`${payload.subtitle}  ·  ${payload.yearScopeLabel}  ·  Generated ${timestamp}`, margin, 19.6)

  let cursorY = 29

  // KPI Strip
  if (payload.includeSections.kpis && payload.kpis.length > 0) {
    const kpiCount = payload.kpis.length
    const gap = 3
    const boxW = (contentW - gap * (kpiCount - 1)) / kpiCount
    const boxH = 18

    payload.kpis.forEach((kpi, idx) => {
      const bx = margin + idx * (boxW + gap)
      doc.setFillColor(...PALETTE.surface)
      doc.setDrawColor(...PALETTE.border)
      doc.setLineWidth(0.25)
      doc.roundedRect(bx, cursorY, boxW, boxH, 1.8, 1.8, 'FD')

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(6.5)
      doc.setTextColor(...PALETTE.slate)
      doc.text(kpi.label.toUpperCase(), bx + 3, cursorY + 5)

      doc.setFontSize(12.5)
      doc.setTextColor(...PALETTE.ink)
      doc.text(kpi.value, bx + 3, cursorY + 11.8)

      if (kpi.sublabel) {
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(6.2)
        doc.setTextColor(...PALETTE.slate)
        doc.text(kpi.sublabel, bx + 3, cursorY + 15.8)
      }
    })

    cursorY += boxH + 6
  }

  // Vector Charts Row
  if (payload.includeSections.charts) {
    const chartH = 56
    const gap = 5
    const leftW = Math.round(contentW * 0.63)
    const rightW = contentW - leftW - gap

    drawPairedBarsVector(doc, margin, cursorY, leftW, chartH, payload.pairedBars)
    drawCoverageVector(doc, margin + leftW + gap, cursorY, rightW, chartH, payload.coverage)
    cursorY += chartH + 4

    // Compact reporting note if trend years have varying n= schools
    if (new Set(payload.trendData.map((d) => d.schools)).size > 1) {
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(6.8)
      doc.setTextColor(...PALETTE.slate)
      const summary = payload.trendData
        .slice()
        .sort((a, b) => a.year - b.year)
        .map((d) => `${d.year}: ${d.enrolled} enr / ${d.graduates} grad (n=${d.schools})`)
        .join('  ·  ')
      doc.text(`Yearly submissions (varying school counts): ${summary}`, margin, cursorY + 2)
      cursorY += 6
    } else {
      cursorY += 2
    }
  }

  // Full Comparison Table (never truncated)
  if (payload.includeSections.comparisonTable && payload.tableRows.length > 0) {
    if (cursorY > pageH - 40) {
      doc.addPage()
      cursorY = 14
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...PALETTE.ink)
    doc.text(`Institution Comparison (${payload.tableRows.length})`, margin, cursorY + 2)
    cursorY += 5

    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 14 },
      head: [payload.tableHeaders],
      body: payload.tableRows,
      showHead: 'everyPage',
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        textColor: PALETTE.ink,
        cellPadding: 2.3,
        lineColor: PALETTE.border,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7,
      },
      alternateRowStyles: {
        fillColor: PALETTE.surface,
      },
      columnStyles: {
        0: { cellWidth: 52 },
        1: { cellWidth: 28 },
      },
    })

    cursorY = getLastTableFinalY(doc, cursorY) + 6
  }

  // Page Footer on Every Page
  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...PALETTE.slate)
    doc.text('Africa Wesleyan Theological Education Association', margin, pageH - 6)
    doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 6, { align: 'right' })
  }

  const dateTag = new Date().toISOString().slice(0, 10)
  doc.save(payload.filename ?? `AWTEA-Report-${dateTag}.pdf`)
}