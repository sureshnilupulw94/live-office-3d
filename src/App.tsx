import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  Armchair,
  Building2,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Crosshair,
  Download,
  FileJson2,
  Focus,
  Grid2X2,
  Map,
  MapPinned,
  Maximize2,
  Minus,
  Moon,
  Move,
  Plus,
  Radio,
  RotateCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Users,
  X,
} from 'lucide-react'
import { OfficeWorld } from './components/OfficeWorld'
import { DEPARTMENTS, DESK_SPOTS, MEETING_ROOMS, TOTAL_HEADCOUNT } from './data/office'
import { AGENT_COUNT, OfficeSimulation } from './sim/tsSimFallback'
import { createOfficeSimulation } from './sim/factory'
import type { SimulationLike } from './sim/types'

type CameraMode = '3d' | 'plan' | 'orbit' | 'follow' | 'walk'
type EditorItem = {
  id: string
  x: number
  z: number
  yaw: number
  scale: number
  color: string
  kind: string
}

const FIRST_NAMES = ['Alex', 'Riley', 'Jordan', 'Sam', 'Taylor', 'Morgan', 'Casey', 'Jamie', 'Drew', 'Avery', 'Cameron', 'Kai', 'Quinn', 'Reese', 'Robin', 'Skyler', 'Emerson', 'Rowan', 'Parker', 'Devon']
const LAST_NAMES = ['Morgan', 'Chen', 'Patel', 'Rivera', 'Brooks', 'Kim', 'Okafor', 'Singh', 'Bennett', 'Shah', 'Carter', 'Park', 'Reed', 'Wong', 'Diaz', 'Ellis', 'Miller', 'Sato', 'Ahmed', 'Ross']
const SENIORITY_ROLES = {
  Leadership: ['Managing Director', 'VP, Strategy', 'Team Lead'],
  Specialist: ['Senior Analyst', 'Associate', 'Principal'],
  Operations: ['Operations Lead', 'Client Partner', 'Coordinator'],
}
const COLORS = ['#d8ff73', '#91c8aa', '#e6b878', '#9eb9d2', '#d39b86', '#b4a3d7']
const FEED = [
  { time: '09:12', name: 'Riley Chen', detail: 'joined North Star review', color: 'mint' },
  { time: '09:08', name: 'Finance', detail: 'team stand-up wrapped', color: 'amber' },
  { time: '09:02', name: 'Jordan Patel', detail: 'moved to Client Room', color: 'blue' },
  { time: '08:56', name: 'People team', detail: 'welcomed 2 visitors', color: 'rose' },
]

function createPeople() {
  return DESK_SPOTS.map((spot, index) => {
    const names = `${FIRST_NAMES[index % FIRST_NAMES.length]} ${LAST_NAMES[(index * 7 + 3) % LAST_NAMES.length]}`
    return {
      id: spot.id,
      name: names,
      department: spot.department,
      role: SENIORITY_ROLES[spot.department.seniority][index % 3],
      seniority: spot.department.seniority,
      presence: index % 9 === 0 ? 'In a meeting' : index % 4 === 0 ? 'Away from desk' : 'At desk',
    }
  })
}

const PEOPLE = createPeople()

function useQualityScaler() {
  const override = new URLSearchParams(window.location.search).get('quality')
  const validOverride = override === 'high' || override === 'medium' || override === 'low' ? override : null
  const [quality, setQuality] = useState<'high' | 'medium' | 'low'>(
    validOverride ?? 'high',
  )

  useEffect(() => {
    if (validOverride) return
    let frames = 0
    let last = performance.now()
    let frameId = 0
    const measure = (now: number) => {
      frames += 1
      if (now - last >= 1800) {
        const fps = (frames * 1000) / (now - last)
        setQuality((current) => {
          if (fps < 23) return 'low'
          if (fps < 38 && current === 'high') return 'medium'
          if (fps > 52 && current === 'low') return 'medium'
          if (fps > 56 && current === 'medium') return 'high'
          return current
        })
        frames = 0
        last = now
      }
      frameId = requestAnimationFrame(measure)
    }
    frameId = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frameId)
  }, [validOverride])

  return quality
}

function formatTime(minutes: number) {
  const hour = Math.floor(minutes / 60)
  const minute = Math.floor(minutes % 60)
  const period = hour >= 12 ? 'PM' : 'AM'
  const displayHour = hour % 12 || 12
  return `${displayHour}:${minute.toString().padStart(2, '0')} ${period}`
}

function getPhase(minutes: number) {
  if (minutes >= 18 * 60) return 'Evening wind-down'
  if (minutes >= 17 * 60) return 'Golden hour'
  if (minutes >= 12 * 60 && minutes < 13 * 60) return 'Lunch rush'
  return 'Focused work'
}

function App() {
  const [simulation, setSimulation] = useState<SimulationLike>(() => new OfficeSimulation())
  const [engine, setEngine] = useState('TS FALLBACK')
  const [simulationMinutes, setSimulationMinutes] = useState(simulation.timeMinutes)
  const [mode, setMode] = useState<CameraMode>('3d')
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null)
  const [selectedAgent, setSelectedAgent] = useState<number | null>(null)
  const [heatmap, setHeatmap] = useState(false)
  const [darkMode, setDarkMode] = useState(true)
  const [search, setSearch] = useState('')
  const [seniority, setSeniority] = useState('All levels')
  const [showExport, setShowExport] = useState(false)
  const [editor, setEditor] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [selectedEditorItem, setSelectedEditorItem] = useState<string | null>(null)
  const [selectedKind, setSelectedKind] = useState('Oak desk')
  const [dragging, setDragging] = useState(false)
  const [editorItems, setEditorItems] = useState<EditorItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('northstar-office-layout') ?? '[]') as EditorItem[]
    } catch (error) {
      console.warn('Unable to restore saved furniture layout; starting with an empty layout.', error)
      return []
    }
  })
  const [undoStack, setUndoStack] = useState<EditorItem[][]>([])
  const [zoom, setZoom] = useState(0)
  const [fitVersion, setFitVersion] = useState(0)
  const [toast, setToast] = useState('')
  const quality = useQualityScaler()
  const selectedDepartment = DEPARTMENTS.find((department) => department.code === selectedTeam) ?? null
  const selectedPerson = selectedAgent === null ? null : PEOPLE[selectedAgent]
  const filteredPeople = useMemo(() => PEOPLE.filter((person) => {
    const matchesSearch = `${person.name} ${person.department.name} ${person.role}`.toLowerCase().includes(search.toLowerCase())
    const matchesSeniority = seniority === 'All levels' || person.seniority === seniority
    const matchesTeam = selectedTeam === null || person.department.code === selectedTeam
    return matchesSearch && matchesSeniority && matchesTeam
  }), [search, selectedTeam, seniority])
  const headcount = selectedDepartment?.headcount ?? TOTAL_HEADCOUNT
  const activeCount = simulation.agents.reduce((total, _, index) => {
    if (index % 8 !== 3) return total
    return total + (simulation.agents[index] === 0 ? 1 : 0)
  }, 0)

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
  }, [darkMode])

  useEffect(() => {
    let active = true
    void createOfficeSimulation(simulation).then((candidate) => {
      if (active && candidate !== simulation) {
        candidate.timeMinutes = simulation.timeMinutes
        setSimulation(candidate)
        setEngine('RUST / WASM')
      }
    }).catch((error: unknown) => {
      console.warn('WASM simulation loading failed; keeping the TypeScript fallback.', error)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    localStorage.setItem('northstar-office-layout', JSON.stringify(editorItems))
  }, [editorItems])

  useEffect(() => {
    const stopDragging = () => setDragging(false)
    window.addEventListener('pointerup', stopDragging)
    window.addEventListener('pointercancel', stopDragging)
    return () => {
      window.removeEventListener('pointerup', stopDragging)
      window.removeEventListener('pointercancel', stopDragging)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 2200)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const updateClock = useCallback((minutes: number) => setSimulationMinutes(minutes), [])
  const addUndoState = useCallback(() => setUndoStack((stack) => [...stack.slice(-19), editorItems]), [editorItems])
  const placeItem = useCallback((x: number, z: number, alt: boolean) => {
    addUndoState()
    const snap = (value: number) => alt ? value : Math.round(value / 0.25) * 0.25
    const item: EditorItem = {
      id: crypto.randomUUID(),
      x: snap(x),
      z: snap(z),
      yaw: 0,
      scale: 1,
      color: selectedKind.includes('Plant') ? '#78956b' : selectedKind.includes('Chair') ? '#536b5e' : '#a47b55',
      kind: selectedKind,
    }
    setEditorItems((items) => [...items, item])
    setSelectedEditorItem(item.id)
  }, [addUndoState, selectedKind])

  const updateSelected = useCallback((update: (item: EditorItem) => EditorItem) => {
    if (!selectedEditorItem) return
    addUndoState()
    setEditorItems((items) => items.map((item) => item.id === selectedEditorItem ? update(item) : item))
  }, [addUndoState, selectedEditorItem])

  const moveEditorItem = useCallback((id: string, x: number, z: number, alt: boolean) => {
    const snap = (value: number) => alt ? value : Math.round(value / 0.25) * 0.25
    setEditorItems((items) => items.map((item) => item.id === id ? { ...item, x: snap(x), z: snap(z) } : item))
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target
      const editingText = target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      if (editingText) return
      if (event.key.toLowerCase() === 'h') setHeatmap((current) => !current)
      if (event.key.toLowerCase() === 'd') setDarkMode((current) => !current)
      if (event.key.toLowerCase() === 'e') setEditor((current) => !current)
      if (event.key.toLowerCase() === 'r' && editor) updateSelected((item) => ({ ...item, yaw: item.yaw + Math.PI / 12 }))
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && editor) {
        event.preventDefault()
        setUndoStack((stack) => {
          const previous = stack[stack.length - 1]
          if (previous) setEditorItems(previous)
          return stack.slice(0, -1)
        })
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && editor && selectedEditorItem) {
        event.preventDefault()
        const source = editorItems.find((item) => item.id === selectedEditorItem)
        if (source) {
          addUndoState()
          const duplicate = { ...source, id: crypto.randomUUID(), x: source.x + 0.5, z: source.z + 0.5 }
          setEditorItems((items) => [...items, duplicate])
          setSelectedEditorItem(duplicate.id)
        }
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && editor && selectedEditorItem) {
        addUndoState()
        setEditorItems((items) => items.filter((item) => item.id !== selectedEditorItem))
        setSelectedEditorItem(null)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [addUndoState, editor, editorItems, selectedEditorItem, updateSelected])

  const exportData = () => {
    const data = {
      company: 'Northstar Financial Group',
      exportedAt: new Date().toISOString(),
      clock: formatTime(simulationMinutes),
      departments: DEPARTMENTS,
      colleagues: PEOPLE.map((person) => ({
        ...person,
        position: Array.from(simulation.agents.slice(person.id * 8, person.id * 8 + 8)),
      })),
      furniture: editorItems,
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'northstar-office-live-data.json'
    link.click()
    URL.revokeObjectURL(url)
    setShowExport(false)
    setToast('Live floor data exported')
  }

  const setSimulationMode = (activity: 'auto' | 'work' | 'lunch' | 'social') => {
    simulation.setActivityMode(activity)
    setToast(`${activity === 'auto' ? 'Automatic' : activity[0].toUpperCase() + activity.slice(1)} activity enabled`)
  }

  const qualityLabel = quality === 'high' ? 'HIGH' : quality === 'medium' ? 'MED' : 'LOW'

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><span /><span /><span /></div>
          <div className="brand-copy">
            <strong>NORTHSTAR</strong>
            <span>FINANCIAL GROUP</span>
          </div>
          <span className="brand-divider" />
          <div className="product-name">LIVE OFFICE <span>3D</span></div>
        </div>
        <div className="topbar-center">
          <span className="live-status"><i /> LIVE FLOOR</span>
          <span className="topbar-clock"><Clock3 size={13} /> {formatTime(simulationMinutes)}</span>
          <span className="topbar-date">WEDNESDAY, MAY 14</span>
        </div>
        <div className="topbar-actions">
          <button className="icon-button help-button" aria-label="Help" onClick={() => setToast('Use H for heatmap · D for theme · E to edit')}><CircleHelp size={16} /></button>
          <button className="icon-button theme-button" aria-label="Toggle theme" onClick={() => setDarkMode((current) => !current)}>
            {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            <kbd>D</kbd>
          </button>
          <button className="export-button" onClick={() => setShowExport(true)}><ArrowDownToLine size={14} /> Export data</button>
          <div className="avatar">NP</div>
        </div>
      </header>

      <section className="dashboard">
        <aside className="left-panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">FLOOR OVERVIEW</div>
              <h1>One office,<br /><em>many moving parts.</em></h1>
            </div>
            <span className="quality-tag"><i /> {qualityLabel}</span>
          </div>
          <div className="floor-stats">
            <div className="stat-card stat-card-large">
              <div className="stat-top"><Users size={15} /> ON THE FLOOR <span className="live-count">LIVE</span></div>
              <div className="stat-number">{headcount}<small> / {TOTAL_HEADCOUNT}</small></div>
              <div className="stat-caption"><span className="tiny-bars"><i /><i /><i /><i /><i /><i /><i /><i /></span> {selectedDepartment ? selectedDepartment.name : 'Across 18 departments'}</div>
            </div>
            <div className="stat-row">
              <div className="stat-card"><div className="stat-top"><Activity size={14} /> IN MOTION</div><div className="stat-number compact">{activeCount}<small> people</small></div><span className="stat-caption">moving through the floor</span></div>
              <div className="stat-card"><div className="stat-top"><Building2 size={14} /> SPACES</div><div className="stat-number compact">25<small> rooms</small></div><span className="stat-caption">18 teams · 7 meeting rooms</span></div>
            </div>
          </div>

          <div className="section-title-row">
            <div className="eyebrow">PEOPLE & TEAMS</div>
            <span className="section-count">{filteredPeople.length.toString().padStart(3, '0')}</span>
          </div>
          <label className="search-box">
            <Search size={15} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a colleague or team..." />
            <kbd>⌘ K</kbd>
          </label>
          <div className="filter-row">
            <label className="select-wrap">
              <select value={seniority} onChange={(event) => setSeniority(event.target.value)}>
                <option>All levels</option>
                <option>Leadership</option>
                <option>Specialist</option>
                <option>Operations</option>
              </select>
              <ChevronDown size={13} />
            </label>
            <button className={`filter-chip ${selectedTeam ? 'active' : ''}`} onClick={() => setSelectedTeam(null)}>
              {selectedTeam ? <><span className="team-swatch" style={{ background: selectedDepartment?.color }} /> {selectedDepartment?.code} <X size={12} /></> : 'All teams'}
            </button>
          </div>
          <div className="people-list">
            {filteredPeople.slice(0, 9).map((person) => (
              <button
                className={`person-row ${selectedAgent === person.id ? 'selected' : ''}`}
                key={person.id}
                onClick={() => { setSelectedAgent(person.id); setMode('follow') }}
              >
                <span className={`person-avatar avatar-${person.id % 6}`}>{person.name.split(' ').map((part) => part[0]).join('')}</span>
                <span className="person-main"><strong>{person.name}</strong><small>{person.role}</small></span>
                <span className="person-team">{person.department.code}</span>
                <i className={`presence presence-${person.id % 4}`} />
              </button>
            ))}
            {filteredPeople.length === 0 && <div className="empty-state">No colleagues match that search.</div>}
          </div>
          <button className="view-all-button" onClick={() => setSearch(search ? '' : ' ')}>View floor directory <ArrowUpRight size={14} /></button>

          <div className="left-panel-divider" />
          <div className="section-title-row"><div className="eyebrow">LIVE FLOOR FEED</div><span className="feed-pulse" /></div>
          <div className="feed-list">
            {FEED.map((event) => (
              <div className="feed-event" key={`${event.time}-${event.name}`}>
                <span className={`feed-marker ${event.color}`} />
                <time>{event.time}</time>
                <p><strong>{event.name}</strong> {event.detail}</p>
              </div>
            ))}
          </div>
          <div className="feed-footer"><span><Radio size={12} /> UPDATING IN REAL TIME</span><button onClick={() => setSimulationMode('auto')}>AUTO <span>ON</span></button></div>
        </aside>

        <section className="workspace">
          <div className="canvas-toolbar">
            <div className="toolbar-group">
              {([
                ['3d', '3D Tilt'],
                ['plan', 'Plan'],
                ['orbit', 'Orbit'],
                ['follow', 'Follow'],
                ['walk', 'Walk'],
              ] as const).map(([key, label]) => (
                <button key={key} className={`view-mode ${mode === key ? 'active' : ''}`} onClick={() => setMode(key)}>
                  {key === 'plan' ? <Map size={13} /> : key === 'follow' ? <Focus size={13} /> : key === 'walk' ? <Move size={13} /> : <Grid2X2 size={13} />}
                  {label}
                </button>
              ))}
            </div>
            <div className="toolbar-group toolbar-actions">
              <button className={`tool-button ${heatmap ? 'tool-active' : ''}`} onClick={() => setHeatmap((current) => !current)}><Activity size={14} /> Heatmap <kbd>H</kbd></button>
              <button className={`tool-button ${editor ? 'tool-active' : ''}`} onClick={() => setEditor((current) => !current)}><Armchair size={14} /> Arrange <kbd>E</kbd></button>
              <span className="tool-separator" />
              <button className="zoom-button" aria-label="Zoom out" onClick={() => setZoom((current) => current - 1)}><Minus size={15} /></button>
              <button className="zoom-button" aria-label="Zoom in" onClick={() => setZoom((current) => current + 1)}><Plus size={15} /></button>
              <button className="fit-button" onClick={() => { setMode('3d'); setZoom(0); setFitVersion((version) => version + 1) }}><Maximize2 size={13} /> Fit</button>
            </div>
          </div>

          {editor && (
            <div className="editor-banner">
              <div className="editor-banner-icon"><Armchair size={16} /></div>
              <div><strong>LAYOUT EDITOR</strong><span>Click the floor to place a {selectedKind.toLowerCase()} · 25cm snap <kbd>ALT</kbd> free place</span></div>
              <button onClick={() => setCatalogOpen((current) => !current)}><Grid2X2 size={14} /> {catalogOpen ? 'Close catalog' : 'Furniture catalog'}</button>
              <div className="editor-tools">
                <button title="Rotate selected (R)" onClick={() => updateSelected((item) => ({ ...item, yaw: item.yaw + Math.PI / 12 }))}><RotateCw size={14} /></button>
                <button title="Scale down" onClick={() => updateSelected((item) => ({ ...item, scale: Math.max(0.25, item.scale - 0.1) }))}><Minus size={14} /></button>
                <button title="Scale up" onClick={() => updateSelected((item) => ({ ...item, scale: Math.min(3, item.scale + 0.1) }))}><Plus size={14} /></button>
                <button title="Undo (Ctrl+Z)" disabled={!undoStack.length} onClick={() => {
                  const previous = undoStack[undoStack.length - 1]
                  if (previous) { setEditorItems(previous); setUndoStack((stack) => stack.slice(0, -1)) }
                }}><Undo2 size={14} /></button>
                <button title="Delete selected" disabled={!selectedEditorItem} onClick={() => {
                  if (selectedEditorItem) { addUndoState(); setEditorItems((items) => items.filter((item) => item.id !== selectedEditorItem)); setSelectedEditorItem(null) }
                }}><Trash2 size={14} /></button>
              </div>
              <button className="editor-close" onClick={() => setEditor(false)}><X size={15} /></button>
            </div>
          )}

          {catalogOpen && (
            <div className="catalog-drawer">
              <div className="catalog-heading"><strong>Furniture catalog</strong><button onClick={() => setCatalogOpen(false)}><X size={14} /></button></div>
              {['Oak desk', 'Ergonomic chair', 'Planter', 'Lounge sofa'].map((item) => (
                <button className={`catalog-item ${selectedKind === item ? 'selected' : ''}`} key={item} onClick={() => setSelectedKind(item)}>
                  <span className="catalog-preview"><Armchair size={16} /></span><span>{item}<small>Click floor to place</small></span>{selectedKind === item && <Check size={14} />}
                </button>
              ))}
              <div className="color-swatches">{COLORS.map((color) => <button key={color} style={{ background: color }} onClick={() => updateSelected((item) => ({ ...item, color }))} aria-label={`Set furniture color ${color}`} />)}<input type="color" aria-label="Choose furniture color" onChange={(event) => updateSelected((item) => ({ ...item, color: event.target.value }))} /></div>
            </div>
          )}

          <div className="office-canvas">
            <OfficeWorld
              simulation={simulation}
              mode={mode}
              selectedTeam={selectedTeam}
              selectedAgent={selectedAgent}
              heatmap={heatmap}
              editor={editor}
              editorItems={editorItems}
              quality={quality}
              zoom={zoom}
              fitVersion={fitVersion}
              dragging={dragging}
              onAgentSelect={(id) => { setSelectedAgent(id); setMode('follow') }}
              onTeamSelect={setSelectedTeam}
              onPlaceItem={placeItem}
              onEditorSelect={setSelectedEditorItem}
              onEditorDragStart={(id) => { addUndoState(); setSelectedEditorItem(id); setDragging(true) }}
              onEditorMove={moveEditorItem}
              onSimulationTick={updateClock}
            />
            {heatmap && <div className="heatmap-legend"><span>LOW ACTIVITY</span><i /><i /><i /><span>HIGH</span></div>}
            {selectedPerson && (
              <div className="info-card">
                <button className="info-close" onClick={() => setSelectedAgent(null)}><X size={14} /></button>
                <span className={`person-avatar avatar-${selectedPerson.id % 6}`}>{selectedPerson.name.split(' ').map((part) => part[0]).join('')}</span>
                <div className="info-main"><strong>{selectedPerson.name}</strong><span>{selectedPerson.role}</span><small><i /> {selectedPerson.presence} · {selectedPerson.department.name}</small></div>
                <div className="info-actions"><button onClick={() => setMode('follow')}><Crosshair size={13} /> Follow</button><button onClick={() => setToast(`Located ${selectedPerson.name}`)}><MapPinned size={13} /> Locate</button></div>
              </div>
            )}
            <div className="canvas-caption"><span className="northstar-dot" /> NORTHSTAR CAMPUS <b>·</b> FLOOR 08 <b>·</b> 64 × 46 M</div>
            <div className="canvas-controls-hint"><span>DRAG TO ORBIT</span><i /> <span>SCROLL TO ZOOM</span><i /> <span>WASD TO WALK</span></div>
            <div className="canvas-coordinates">N 40° 42' 46" · W 74° 00' 21"</div>
          </div>

          <div className="bottom-deck">
            <div className="day-dial-card">
              <div className="dial-wrap">
                <svg viewBox="0 0 100 100" className="day-dial">
                  <circle className="dial-track" cx="50" cy="50" r="43" />
                  <circle className="dial-progress" cx="50" cy="50" r="43" style={{ strokeDashoffset: 270 - ((simulationMinutes - 510) / 660) * 270 }} />
                </svg>
                <div className="dial-sun"><Sun size={16} /></div>
              </div>
              <div className="dial-copy"><div className="eyebrow">OFFICE DAY</div><strong>{formatTime(simulationMinutes)}</strong><span>{getPhase(simulationMinutes)}</span></div>
              <div className="day-scrub">
                <div className="scrub-labels"><span>08:30</span><span>19:30</span></div>
                <input type="range" min="510" max="1170" value={simulationMinutes} onChange={(event) => {
                  const value = Number(event.target.value)
                  simulation.timeMinutes = value
                  setSimulationMinutes(value)
                }} aria-label="Set office day time" />
                <div className="day-markers"><i /><i /><i /><i /><i /></div>
              </div>
              <button className="activity-select" onClick={() => setSimulationMode(simulationMinutes >= 720 && simulationMinutes < 780 ? 'lunch' : 'auto')}><Sparkles size={13} /> {simulationMinutes >= 720 && simulationMinutes < 780 ? 'Lunch rush' : 'Auto activity'} <ChevronDown size={13} /></button>
            </div>
            <div className="department-strip">
              <div className="strip-title"><div className="eyebrow">DEPARTMENT PULSE</div><button onClick={() => setSelectedTeam(null)}>ALL 18 <ArrowUpRight size={12} /></button></div>
              <div className="department-list">
                {DEPARTMENTS.map((department, index) => (
                  <button className={`department-pill ${selectedTeam === department.code ? 'selected' : ''}`} key={department.code} onClick={() => setSelectedTeam(selectedTeam === department.code ? null : department.code)} title={`${department.name}: ${department.headcount} colleagues`}>
                    <i style={{ background: department.color }} />
                    <span>{department.code}</span>
                    <small>{department.headcount.toString().padStart(2, '0')}</small>
                    <span className="dept-mini-bars"><i style={{ height: `${30 + (index * 19) % 66}%` }} /><i style={{ height: `${38 + (index * 11) % 58}%` }} /><i style={{ height: `${28 + (index * 23) % 64}%` }} /></span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </section>

      <footer className="statusbar">
        <div><span className="status-signal" /> SIMULATION ACTIVE <b>·</b> {AGENT_COUNT} AGENTS <b>·</b> {MEETING_ROOMS.length} MEETING ROOMS</div>
        <div className="status-center"><span>ENGINE</span> {engine} <b>·</b> QUALITY <strong>{qualityLabel}</strong></div>
        <div><span>LAST SYNC</span> JUST NOW <b>·</b> <button onClick={() => setToast('All systems operational')}>STATUS <i /></button></div>
      </footer>

      {showExport && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowExport(false)
        }}>
          <section className="export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title">
            <button className="modal-close" onClick={() => setShowExport(false)} aria-label="Close export dialog"><X size={17} /></button>
            <div className="modal-icon"><FileJson2 size={21} /></div>
            <div className="eyebrow">NORTHSTAR DATA EXPORT</div>
            <h2 id="export-title">Take the pulse<br /><em>with you.</em></h2>
            <p>Export the live floor snapshot, colleague directory, department details, and saved furniture layout as a JSON file.</p>
            <div className="export-summary"><span><Users size={14} /> {PEOPLE.length} colleagues</span><span><Building2 size={14} /> 18 departments</span><span><Armchair size={14} /> {editorItems.length} custom items</span></div>
            <button className="modal-primary" onClick={exportData}><Download size={15} /> Download JSON snapshot</button>
            <span className="modal-footnote">Generated locally · No data leaves your browser</span>
          </section>
        </div>
      )}
      {toast && <div className="toast"><Check size={14} /> {toast}</div>}
      <button className="quality-fab" onClick={() => setToast(`Adaptive renderer: ${qualityLabel.toLowerCase()} quality`)} title="Adaptive rendering quality"><Activity size={13} /></button>
    </main>
  )
}

export default App
