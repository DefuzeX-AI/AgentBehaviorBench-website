import { useEffect, useRef, useState } from 'react'
import csvUrl from '../data/agent-failures.csv?url'

const behaviorColumns = ['Scenario', 'input', 'expect behavior', 'Abnormal behavior'] as const
const analysisColumns = ['root cause', 'symptom', 'error type(origin)'] as const
const columns = ['Agent', ...behaviorColumns, ...analysisColumns] as const
const pageSize = 10

type Column = typeof columns[number]
type CaseData = Record<Column, string>
type FailureCase = { number: number; data: CaseData; searchable: string }
type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'loaded'; cases: FailureCase[] }

async function readCases(signal: AbortSignal): Promise<FailureCase[]> {
  const [response, { parse }] = await Promise.all([
    fetch(csvUrl, { signal }),
    import('csv-parse/browser/esm/sync'),
  ])
  if (!response.ok) throw new Error('Could not load failure cases')

  const rows: CaseData[] = parse(await response.text(), {
    bom: true,
    columns: (header: string[]) => {
      if (header.length !== columns.length || columns.some((column, index) => column !== header[index])) {
        throw new Error('Unexpected failure case columns')
      }
      return header
    },
    skip_empty_lines: true,
  })
  return rows.map((data, index) => ({
    number: index + 1,
    data,
    searchable: Object.values(data).join('\n').toLowerCase(),
  }))
}

export default function AgentFailures() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    readCases(controller.signal).then(
      (cases) => {
        if (!controller.signal.aborted) setState({ status: 'loaded', cases })
      },
      () => {
        if (!controller.signal.aborted) setState({ status: 'error' })
      },
    )
    return () => controller.abort()
  }, [attempt])

  return (
    <article className="mx-auto w-full max-w-7xl pb-12 lg:px-6">
      <h1 className="text-3xl text-primary md:text-4xl">Agent Failures</h1>
      {state.status === 'loading' && <p role="status" className="mt-4 text-sm text-muted">Loading failure cases…</p>}
      {state.status === 'error' && (
        <p role="alert" className="mt-4 text-sm text-muted">
          Failure cases could not be loaded.{' '}
          <button type="button" className="cursor-pointer text-primary underline" onClick={() => {
            setState({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}>Retry</button>
        </p>
      )}
      {state.status === 'loaded' && (
        state.cases.length > 0 ? <FailureCatalogue cases={state.cases} /> : (
          <p className="mt-4 text-sm text-muted">No failure cases are currently listed.</p>
        )
      )}
    </article>
  )
}

function FailureCatalogue({ cases }: { cases: FailureCase[] }) {
  const [query, setQuery] = useState('')
  const [agent, setAgent] = useState('')
  const [page, setPage] = useState(0)
  const [selectedNumber, setSelectedNumber] = useState<number>()
  const detail = useRef<HTMLElement>(null)
  const agents = [...new Set(cases.map((entry) => entry.data.Agent))].sort()
  const search = query.trim().toLowerCase()
  const matches = cases.filter(({ data, searchable }) => (!agent || data.Agent === agent) && searchable.includes(search))
  const pageCount = Math.ceil(matches.length / pageSize)
  const visible = matches.slice(page * pageSize, (page + 1) * pageSize)
  const current = visible.find(({ number }) => number === selectedNumber) ?? visible[0]

  function selectCase(number: number) {
    setSelectedNumber(number)
    if (!window.matchMedia('(min-width: 80rem)').matches) {
      requestAnimationFrame(() => detail.current?.focus())
    }
  }

  return (
    <>
      <p className="mt-4 text-sm text-muted">{cases.length} cases across {agents.length} agents</p>
      <div className="mt-6 flex flex-wrap items-end gap-4">
        <label className="min-w-56 flex-1 text-sm font-semibold">
          Search cases
          <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0) }}
            placeholder="Search agents, scenarios, or failure details"
            className="mt-2 block w-full rounded border border-border bg-background px-3 py-2 font-normal outline-primary" />
        </label>
        <div>
          <label htmlFor="failure-agent" className="text-sm font-semibold">Agent</label>
          <select id="failure-agent" value={agent} onChange={(event) => { setAgent(event.target.value); setPage(0) }}
            className="mt-2 block rounded border border-border bg-background px-3 py-2 text-sm outline-primary">
            <option value="">All agents</option>
            {agents.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        {(agent || query) && (
          <button type="button" onClick={() => { setQuery(''); setAgent(''); setPage(0) }}
            className="cursor-pointer py-2 text-sm text-primary underline underline-offset-4">Clear filters</button>
        )}
      </div>
      <p role="status" className="mt-4 text-xs text-muted">
        {current ? `${page * pageSize + 1}–${page * pageSize + visible.length} of ${matches.length} cases` : 'No matching cases'}
      </p>

      {current && (
        <div className="mt-3 grid items-start gap-6 xl:grid-cols-[minmax(13rem,17rem)_minmax(0,1fr)]">
          <section aria-label="Matching cases">
            <ul className="divide-y divide-border rounded border border-border">
              {visible.map(({ number, data }) => (
                <li key={number}>
                  <button type="button" aria-pressed={current.number === number} onClick={() => selectCase(number)}
                    className="block w-full cursor-pointer px-3 py-2.5 text-left hover:bg-primary/5 aria-pressed:bg-primary/8 focus-visible:outline-2 focus-visible:outline-primary">
                    <span className="block text-xs font-semibold text-primary">{data.Agent} · Case {number}</span>
                    <span className="mt-0.5 line-clamp-2 text-sm">{data.Scenario || 'Untitled scenario'}</span>
                  </button>
                </li>
              ))}
            </ul>
            {pageCount > 1 && (
              <nav aria-label="Case pages" className="mt-3 flex items-center justify-between gap-2 text-xs">
                <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}
                  className="cursor-pointer rounded border border-border px-2.5 py-1.5 text-primary disabled:cursor-default disabled:text-muted">
                  Previous
                </button>
                <span className="text-muted">{page + 1} / {pageCount}</span>
                <button type="button" disabled={page + 1 === pageCount} onClick={() => setPage(page + 1)}
                  className="cursor-pointer rounded border border-border px-2.5 py-1.5 text-primary disabled:cursor-default disabled:text-muted">
                  Next
                </button>
              </nav>
            )}
          </section>
          <section key={current.number} ref={detail} tabIndex={-1} aria-label={`Case ${current.number} details`} className="min-w-0 space-y-4">
            <div>
              <h2 className="text-xl text-primary">{current.data.Agent}</h2>
              <p className="mt-1 text-xs text-muted">Case {current.number}</p>
            </div>
            <CaseTable title="Scenario and behaviour" columns={behaviorColumns} data={current.data} />
            <CaseTable title="Failure analysis" columns={analysisColumns} data={current.data} />
          </section>
        </div>
      )}
    </>
  )
}

function CaseTable({ title, columns, data }: { title: string; columns: readonly Column[]; data: CaseData }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-136 table-fixed border-collapse border border-border text-left text-sm">
        <caption className="pb-2 text-left font-semibold">{title}</caption>
        <thead className="bg-primary/5">
          <tr>
            {columns.map((column) => <th key={column} scope="col" className="border border-border px-3 py-2">{column}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr>
            {columns.map((column) => (
              <td key={column} className="border border-border px-3 py-3 align-top wrap-anywhere whitespace-pre-wrap">
                {column === 'input' && data[column].length > 1200 ? (
                  <details>
                    <summary className="cursor-pointer text-primary">Read full input</summary>
                    <p className="mt-2">{data[column]}</p>
                  </details>
                ) : data[column] || '—'}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}
