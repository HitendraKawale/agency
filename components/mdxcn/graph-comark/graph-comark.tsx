"use client"

import type { ComponentType } from "react"

import {
  GRAPH_ADAPTERS,
  type GraphTag,
} from "@/components/mdxcn/graph-comark/adapters"
import { fromMarkdown } from "@/components/mdxcn/graph-comark/from-markdown"
import { GraphRow } from "@/components/mdxcn/graph-comark/layout"
import { Annotate } from "@/components/mdxcn/annotate/annotate"
import { Callout } from "@/components/mdxcn/callout/callout"
import { Changelog } from "@/components/mdxcn/changelog/changelog"
import { Chat } from "@/components/mdxcn/chat/chat"
import { Decision } from "@/components/mdxcn/decision/decision"
import { Endpoint } from "@/components/mdxcn/endpoint/endpoint"
import { Env } from "@/components/mdxcn/env/env"
import { Faq } from "@/components/mdxcn/faq/faq"
import { GraphActivity } from "@/components/mdxcn/graph-activity/graph-activity"
import { GraphBars } from "@/components/mdxcn/graph-bars/graph-bars"
import { GraphBoard } from "@/components/mdxcn/graph-board/graph-board"
import { GraphBullet } from "@/components/mdxcn/graph-bullet/graph-bullet"
import { GraphCalendar } from "@/components/mdxcn/graph-calendar/graph-calendar"
import { GraphCells } from "@/components/mdxcn/graph-cells/graph-cells"
import { GraphCheck } from "@/components/mdxcn/graph-check/graph-check"
import { GraphCompare } from "@/components/mdxcn/graph-compare/graph-compare"
import { GraphCountdown } from "@/components/mdxcn/graph-countdown/graph-countdown"
import { GraphDiff } from "@/components/mdxcn/graph-diff/graph-diff"
import { GraphFlow } from "@/components/mdxcn/graph-flow/graph-flow"
import { GraphFunnel } from "@/components/mdxcn/graph-funnel/graph-funnel"
import { GraphGantt } from "@/components/mdxcn/graph-gantt/graph-gantt"
import { GraphHeatmap } from "@/components/mdxcn/graph-heatmap/graph-heatmap"
import { GraphInvoice } from "@/components/mdxcn/graph-invoice/graph-invoice"
import { GraphKpi } from "@/components/mdxcn/graph-kpi/graph-kpi"
import { GraphMatrix } from "@/components/mdxcn/graph-matrix/graph-matrix"
import { GraphMeter } from "@/components/mdxcn/graph-meter/graph-meter"
import { GraphPlot } from "@/components/mdxcn/graph-plot/graph-plot"
import { GraphRank } from "@/components/mdxcn/graph-rank/graph-rank"
import { GraphScore } from "@/components/mdxcn/graph-score/graph-score"
import { GraphSheet } from "@/components/mdxcn/graph-sheet/graph-sheet"
import { GraphSlope } from "@/components/mdxcn/graph-slope/graph-slope"
import { GraphSpark } from "@/components/mdxcn/graph-spark/graph-spark"
import { GraphSpec } from "@/components/mdxcn/graph-spec/graph-spec"
import { GraphStack } from "@/components/mdxcn/graph-stack/graph-stack"
import { GraphStat } from "@/components/mdxcn/graph-stat/graph-stat"
import { GraphTable } from "@/components/mdxcn/graph-table/graph-table"
import { GraphTimeline } from "@/components/mdxcn/graph-timeline/graph-timeline"
import { GraphTimer } from "@/components/mdxcn/graph-timer/graph-timer"
import { GraphTree } from "@/components/mdxcn/graph-tree/graph-tree"
import { GraphUptime } from "@/components/mdxcn/graph-uptime/graph-uptime"
import { GraphWaffle } from "@/components/mdxcn/graph-waffle/graph-waffle"
import { GraphWaterfall } from "@/components/mdxcn/graph-waterfall/graph-waterfall"
import { Keys } from "@/components/mdxcn/keys/keys"
import { Quote } from "@/components/mdxcn/quote/quote"
import { Steps } from "@/components/mdxcn/steps/steps"
import { Terminal } from "@/components/mdxcn/terminal/terminal"

type AnyGraph = ComponentType<Record<string, unknown>>

export type GraphComponentMap = {
  [K in GraphTag]?: AnyGraph
}

/** Wrap the graphs you installed. Pass the result to Comark's `components` prop. */
export function createGraphComponents(installed: GraphComponentMap) {
  const out: Record<string, AnyGraph> = {
    row: fromMarkdown(GraphRow, GRAPH_ADAPTERS.row),
  }

  for (const [tag, Component] of Object.entries(installed)) {
    if (!Component) continue
    const adapter = GRAPH_ADAPTERS[tag as GraphTag]
    out[tag] = fromMarkdown(Component as AnyGraph, adapter)
  }

  return out
}

/** Full tag map after `shadcn add …/r/all.json`. Same shape as the demo repo. */
export const graphComponents = createGraphComponents({
  callout: Callout,
  quote: Quote,
  steps: Steps,
  terminal: Terminal,
  changelog: Changelog,
  annotate: Annotate,
  decision: Decision,
  chat: Chat,
  env: Env,
  endpoint: Endpoint,
  keys: Keys,
  faq: Faq,
  "graph-table": GraphTable,
  "graph-sheet": GraphSheet,
  "graph-invoice": GraphInvoice,
  "graph-spec": GraphSpec,
  "graph-matrix": GraphMatrix,
  "graph-compare": GraphCompare,
  "graph-diff": GraphDiff,
  "graph-stat": GraphStat,
  "graph-kpi": GraphKpi,
  "graph-spark": GraphSpark,
  "graph-plot": GraphPlot,
  "graph-bars": GraphBars,
  "graph-slope": GraphSlope,
  "graph-cells": GraphCells,
  "graph-meter": GraphMeter,
  "graph-waffle": GraphWaffle,
  "graph-stack": GraphStack,
  "graph-funnel": GraphFunnel,
  "graph-waterfall": GraphWaterfall,
  "graph-rank": GraphRank,
  "graph-bullet": GraphBullet,
  "graph-heatmap": GraphHeatmap,
  "graph-activity": GraphActivity,
  "graph-calendar": GraphCalendar,
  "graph-uptime": GraphUptime,
  "graph-flow": GraphFlow,
  "graph-tree": GraphTree,
  "graph-timeline": GraphTimeline,
  "graph-gantt": GraphGantt,
  "graph-check": GraphCheck,
  "graph-board": GraphBoard,
  "graph-score": GraphScore,
  "graph-timer": GraphTimer,
  "graph-countdown": GraphCountdown,
} as GraphComponentMap)

export const graphTags = Object.keys(graphComponents)
