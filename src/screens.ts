// Menu screens. Each function renders one screen into the #ui overlay.
import { FORMATIONS, PITCHES, CMD_SUB, CMD_TACTIC, cmd, lineOf, minute, subAllowed, stoppage, noMoreSubs, tooFew, type State } from './sim.ts';
import { TEAMS, POS, LEAGUE_COUNTRIES, leagueLabel, type TeamDef, team, rating, pickLineup, onlineMatch } from './data.ts';
import { type MatchRun, type Side, makeSpec, choosePitch } from './match.ts';
import { type Options, options, saveOptions, minuteOptions, MATCH_MINUTES, highlights, deleteHighlight, addHighlights, playable, download, upload, customTeams, customTactics, type Highlight } from './store.ts';
import { statRows } from './render.ts';
import { logo, goalScene, icon, actionIcon, shirt } from './art.ts';
import { Net, savedServer, serverUrl, siteUrl, liveServer } from './net.ts';
import { h, show, title, btn, row, back, select, toggle, input, table, toast, type Child } from './ui.ts';
import type { App } from './main.ts';
import { compMenu } from './compScreens.ts';
import { clubMenu } from './clubScreens.ts';
import { token } from './api.ts';
import { careerMenu } from './careerScreens.ts';
import { editorMenu } from './editors.ts';
import { t as tr, lang, setLang, LANGS } from './i18n.ts';
import pkg from '../package.json' with { type: 'json' };

export function mainMenu(app: App) {
  const tile = (cls: string, mark: Parameters<typeof icon>[0], name: string, sub: string, open: () => void) =>
    btn([h('b', {}, icon(mark), name), h('span', {}, sub)], open, `tile ${cls}`);
  const small = (mark: Parameters<typeof icon>[0], name: string, open: () => void) => btn([icon(mark), name], open);
  show(h('div', { className: 'menu' },
    h('div', { className: 'hero' }, logo(), goalScene(), h('small', {}, `Kickabout ${pkg.version}`)),
    h('div', { className: 'actions' },
      btn([h('span', {}, h('b', {}, tr('Zagraj mecz')), h('small', {}, tr('Z komputerem albo we dwoje'))), icon('play')], () => friendly(app), 'primary play'),
      h('div', { className: 'tiles' },
        tile('', 'career', tr('Kariera'), tr('20 sezonów'), () => careerMenu(app)),
        tile('', 'cup', tr('Rozgrywki'), tr('Liga, puchar, turniej'), () => compMenu(app)),
        tile('blue', 'online', tr('Gra online'), tr('Szybki mecz, pokój'), () => online(app)),
        tile('blue', 'shirt', tr('Mój klub'), tr('Skład i transfery'), () => clubMenu(app)),
      ),
      h('div', { className: 'dock' },
        small('edit', tr('Edytory'), () => editorMenu(app)),
        small('play', tr('Powtórki'), () => highlightsScreen(app)),
        small('options', tr('Opcje'), () => optionsScreen(app)),
        // The app opens it in the system browser (Capacitor hands off external URLs).
        siteUrl() && Object.assign(small('account', tr('Konto'), () => { location.href = siteUrl(); }), { title: tr('Strona www i konto') }),
      ),
    ),
  ));
}

export const allTeams = (): TeamDef[] => TEAMS.map((t) => team(t.id, customTeams()));
const COUNTRY_NAME = new Map(LEAGUE_COUNTRIES.map((c) => [c.code, c.name]));
/** Team picker options grouped by league division and national-team region. */
export const teamOptions = (): [string, string, string][] => allTeams().map((x) => [x.id, x.name,
  x.national ? (x.country === 'eu' ? tr('Reprezentacje – Europa') : tr('Reprezentacje – reszta świata')) : leagueLabel(COUNTRY_NAME.get(x.country) ?? x.country, x.division)]);
const CONTROL: [number, string][] = [[1, tr('Gracz 1')], [2, tr('Gracz 2')], [0, tr('Komputer')]];

function friendly(app: App, state = { home: TEAMS[0].id, away: TEAMS[1].id, hh: 1, ah: 0, pitch: options().pitch, sides: [{}, {}] as Partial<Side>[] }) {
  const again = () => friendly(app, state);
  const o = options();
  show(
    title(tr('Mecz towarzyski')),
    select(tr('Gospodarze'), state.home, teamOptions(), (v) => { state.home = v; state.sides[0] = {}; again(); }),
    select(tr('Steruje'), state.hh, CONTROL, (v) => { state.hh = v; }),
    btn(tr('Skład i taktyka gospodarzy'), () => lineupScreen(team(state.home, customTeams()), state.sides[0], again), 'ghost'),
    select(tr('Goście'), state.away, teamOptions(), (v) => { state.away = v; state.sides[1] = {}; again(); }),
    select(tr('Steruje'), state.ah, CONTROL, (v) => { state.ah = v; }),
    btn(tr('Skład i taktyka gości'), () => lineupScreen(team(state.away, customTeams()), state.sides[1], again), 'ghost'),
    select(tr('Murawa'), state.pitch, pitchOptions(), (v) => { state.pitch = v; }),
    h('p', { className: 'hint' }, tr('Długość: {0} min • dogrywka: {1} • karne: {2} (zmień w Opcjach)', o.minutes, o.extraTime ? tr('tak') : tr('nie'), o.penalties ? tr('tak') : tr('nie'))),
    row(back(() => app.menu()), btn(tr('Graj!'), () => {
      const custom = customTeams();
      const spec = makeSpec(
        { team: team(state.home, custom), human: state.hh, ...state.sides[0] },
        { team: team(state.away, custom), human: state.ah, ...state.sides[1] },
        { ...o, pitch: state.pitch },
      );
      app.startMatch(spec, () => friendly(app, state));
    }, 'primary')),
  );
}

export const pitchOptions = (): [number, string][] => [...PITCHES.map((p, i): [number, string] => [i, tr(p.name)]), [7, tr('Losowa')], [8, tr('Zależna od pory roku')]];

export function optionsScreen(app: App) {
  const o = options();
  const set = <K extends keyof Options>(k: K) => (v: Options[K]) => { o[k] = v; saveOptions(o); app.applyOptions(); };
  show(
    title(tr('Opcje')),
    select(tr('Poziom komputera'), o.level, [[0, tr('Łatwy')], [1, tr('Normalny')], [2, tr('Trudny')]], set('level')),
    select(tr('Długość meczu'), o.minutes, minuteOptions(), set('minutes')),
    toggle(tr('Dogrywka przy remisie'), o.extraTime, set('extraTime')),
    toggle(tr('Rzuty karne przy remisie'), o.penalties, set('penalties')),
    select(tr('Murawa (domyślna)'), o.pitch, pitchOptions(), set('pitch')),
    select(tr('Kamera'), o.zoom, [[0, tr('Daleko — widać więcej boiska')], [1, tr('Normalnie')], [2, tr('Blisko — więksi zawodnicy')]], set('zoom')),
    toggle(tr('Automatyczne powtórki goli'), o.autoReplay, set('autoReplay')),
    toggle(tr('Zapisuj najlepsze momenty'), o.autoSaveHighlights, set('autoSaveHighlights')),
    toggle(tr('Dźwięk'), o.sound, set('sound')),
    toggle(tr('Muzyka w menu'), o.music, set('music')),
    select(tr('Język / Language'), lang(), LANGS, (v) => setLang(v)),
    btn(tr('Sterowanie'), () => controlsHelp(() => optionsScreen(app))),
    back(() => app.menu()),
  );
}

const SKILLS: [keyof TeamDef['players'][0], string][] = [['pa', tr('Pod')], ['sh', tr('Str')], ['he', tr('Gło')], ['ta', tr('Odb')], ['co', tr('Kon')], ['sp', tr('Szy')]];
const tacticNames = () => [...FORMATIONS.map((f) => f.name), ...customTactics().map((c) => c.name)];
const tacticShapes = () => [...FORMATIONS.map((f) => f.pos), ...customTactics().map((c) => c.pos)];

function playerRow(t: TeamDef, n: number, label: string) {
  const p = t.players[n];
  return [label, tr(POS[p.pos]), p.name, ...SKILLS.map(([k]) => (p.pos === 0 && k !== 'sp' ? '–' : p[k] as number)), p.pos === 0 ? p.gk : rating(p)];
}

/** Pre-match lineup: pick a tactic and swap any two players (starters or bench). */
export function lineupScreen(t: TeamDef, side: Partial<Side>, done: () => void) {
  side.tactic ??= t.formation;
  side.lineup ??= pickLineup(t.players, tacticShapes()[side.tactic]);
  let picked = -1;
  const draw = () => {
    const lineup = side.lineup!, bench = t.players.map((_, i) => i).filter((i) => !lineup.includes(i));
    const order = [...lineup, ...bench];
    const shape = tacticShapes()[side.tactic!];
    show(
      title(t.name, tr('Dotknij dwóch zawodników, aby zamienić ich miejscami')),
      select(tr('Taktyka'), side.tactic!, tacticNames().map((n, i): [number, string] => [i, n]), (v) => { side.tactic = v; side.lineup = pickLineup(t.players, tacticShapes()[v]); draw(); }),
      table(['', tr('Poz'), tr('Zawodnik'), ...SKILLS.map(([, l]) => l), tr('Oc')],
        order.map((n, i) => playerRow(t, n, i < 11 ? tr(POS[lineOf(shape[i], i)]) : tr('ław'))),
        (i) => {
          if (picked < 0) { picked = i; return draw(); }
          const a = order[picked], b = order[i];
          const la = lineup.indexOf(a), lb = lineup.indexOf(b);
          if (la >= 0) lineup[la] = b;
          if (lb >= 0) lineup[lb] = a;
          picked = -1;
          draw();
        },
        (i) => i === picked),
      row(btn(tr('Najlepszy skład'), () => { side.lineup = pickLineup(t.players, shape); draw(); }, 'ghost'), btn(tr('Gotowe'), done, 'primary')),
    );
  };
  draw();
}

/** In-match squad: tactic changes and substitutions go through the simulation as commands. */
function liveSquad(app: App, run: MatchRun, t: number) {
  const s = run.s, names = run.info.players[t];
  let off = -1, on = -1; // pitch slot coming off, squad index coming on
  const surname = (n: number) => names[n].split(' ').at(-1)!;
  const kit = (keeper: boolean) => (keeper ? run.info.keepers[t] : run.info.kits[t].shirt);
  // What this screen shows of the match: online a command takes effect only some frames later.
  const shown = () => JSON.stringify([s.pending?.[t] ?? [], s.bench[t], s.tactic[t], s.subWindows[t], s.teams[t].map((p) => p.off)]);
  const draw = () => {
    if (!s.bench[t].includes(on)) on = -1; // he has come on since he was picked
    const shape = s.tactics[t][s.tactic[t]], deepest = Math.max(1, ...shape.map((x) => x[1]));
    const pend = s.pending?.[t] ?? [];
    // Across the pitch as in the tactic; our goal at the bottom, the most advanced man at the top.
    const spots: [number, number][] = [];
    for (const [px, py] of shape) {
      let x = Math.max(0, Math.min(1, (px - 100) / 800)), y = 1 - py / deepest;
      // Men a custom tactic puts on one spot stand apart here, so that each can be tapped.
      for (let k = 0; k < 45 && spots.some(([a, b]) => Math.abs(a - x) < 0.12 && Math.abs(b - y) < 0.12); k++) { y -= 0.12; if (y < 0) { y = 1; x = (x + 0.2) % 1; } }
      spots.push([x, y]);
    }
    // Waiting changes count as made, in one stoppage.
    const extra = s.extraTime && s.period >= 2 ? 1 : 0;
    const dots = (label: string, left: number, all: number) => h('span', { role: 'img', ariaLabel: `${label}: ${left}/${all}` },
      label, ...Array.from({ length: all }, (_, i) => h('i', { className: i < left ? 'on' : '' })));
    const spot = (p: State['teams'][number][number], i: number) => {
      const waits = pend.find(([a]) => a === i);
      const el = h('button', {
        disabled: !!p.off, ariaPressed: String(off === i),
        ariaLabel: `${p.n + 1} ${names[p.n]}${p.off ? ` (${tr('cz. k.')})` : p.yel ? `, ${tr('Żółta kartka')}` : ''}${waits ? ` ⇄ ${names[waits[1]]}` : ''}`,
        onclick: () => { off = i; draw(); },
      }, shirt(kit(i === 0), p.n + 1), h('span', {}, surname(p.n)), !p.off && p.yel > 0 && h('i'), waits && h('b', {}, '⇄'));
      el.dataset.key = `off${i}`;
      el.style.setProperty('--x', String(spots[i][0]));
      el.style.setProperty('--y', String(spots[i][1]));
      return el;
    };
    const sub = (n: number) => {
      const p = s.squads[t][n], waits = pend.find(([, b]) => b === n);
      const el = h('button', { ariaPressed: String(on === n), onclick: () => { on = n; draw(); } },
        shirt(kit(p.pos === 0), n + 1), h('span', {}, names[n], waits && ` ⇄ ${surname(s.teams[t][waits[0]].n)}`), tr(POS[p.pos]), h('b', {}, p.pos === 0 ? p.gk : rating(p)));
      el.dataset.key = `on${n}`;
      return h('li', {}, el);
    };
    const takeBack = pend.some(([a, b]) => a === off && b === on);
    const change = () => {
      if (noMoreSubs(s)) return toast(tr('Przed rzutami karnymi i w ich trakcie nie ma zmian'));
      if (!takeBack) {
        if (s.subsLeft[t] <= pend.filter(([a, b]) => a !== off && b !== on).length) return toast(tr('Wykorzystano wszystkie zmiany'));
        if (!subAllowed(s, t)) return toast(tr('Wykorzystano wszystkie przerwy na zmiany'));
        if (!stoppage(s) && !s.teams[t][off].off) toast(tr('Zmiana przy najbliższej przerwie w grze'));
      }
      run.command(t, cmd(CMD_SUB, off, on));
      off = on = -1;
      draw();
    };
    const tactic = select('', s.tactic[t], tacticNames().slice(0, s.tactics[t].length).map((n, i): [number, string] => [i, n]), (v) => { run.command(t, cmd(CMD_TACTIC, v)); }).querySelector('select')!;
    tactic.ariaLabel = tr('Taktyka');
    // Redrawing must not lose the keyboard focus or the place in the bench list.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key, scrolled = document.querySelector('.bench')?.scrollTop ?? 0;
    const bench = h('ul', { className: 'bench' }, ...s.bench[t].map(sub));
    const apply = btn(takeBack ? tr('Cofnij zmianę') : tr('Zrób zmianę'), change, 'primary');
    apply.disabled = off < 0 || on < 0 || !!s.teams[t][off].off;
    const view = h('div', { className: 'squad' },
      h('header', {}, h('h1', {}, tr('Zmiany')), tactic,
        h('div', { className: 'dots' },
          dots(tr('Zmiany'), s.subsLeft[t] - pend.length, 5 + extra),
          dots(tr('Przerwy'), Math.max(0, s.subWindows[t] - (pend.length ? 1 : 0)), 3 + extra))),
      h('div', { className: 'pitch' }, ...s.teams[t].map(spot)),
      h('p', { className: 'prompt', ariaLive: 'polite' }, off < 0 ? tr('Dotknij zawodnika na boisku') : tr('Schodzi {0}, wchodzi:', names[s.teams[t][off].n])),
      bench,
      row(back(() => pauseMenu(app, run)), apply),
    );
    show(view);
    const now = shown(), watch = setInterval(() => {
      if (!view.isConnected) clearInterval(watch); // left, or drawn anew
      else if (shown() !== now) draw();
    }, 50);
    bench.scrollTop = scrolled;
    if (focused) document.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
  };
  draw();
}

export function pauseMenu(app: App, run: MatchRun) {
  const local = !run.spec.net;
  const humanTeams = local ? [0, 1].filter((t) => run.spec.humans[t] || run.spec.manage?.includes(t)) : [run.me];
  show(
    title(tr('Pauza'), `${run.info.shorts[0]} ${run.s.score[0]}:${run.s.score[1]} ${run.info.shorts[1]}`),
    h('nav', {},
      btn(tr('Wznów'), () => run.togglePause(), 'primary big'),
      ...humanTeams.map((t) => btn(tr('Zmiany i taktyka{0}', humanTeams.length > 1 ? ` (${run.info.shorts[t]})` : ''), () => liveSquad(app, run, t))),
      btn(tr('Przebieg meczu'), () => matchReport(app, run)),
      btn(tr('Sterowanie'), () => controlsHelp(() => pauseMenu(app, run))),
      app.voice && btn(app.voice.muted ? tr('Włącz mój mikrofon') : tr('Wycisz mój mikrofon'), () => { app.voice!.toggleMute(); pauseMenu(app, run); }),
      app.voice && btn(app.voice.deaf ? tr('Słuchaj przeciwnika') : tr('Wycisz przeciwnika'), () => { app.voice!.toggleDeaf(); pauseMenu(app, run); }),
      local && btn(tr('Powtórka'), () => {
        const clip = run.clip(run.s.frame - 360, tr('Ostatnie sekundy'));
        if (clip) run.play(clip);
      }),
      btn(tr('Wyjdź z meczu'), () => { if (confirm(tr('Wyjść z meczu? Wynik nie zostanie zapisany.'))) app.quitMatch(); }, 'ghost'),
    ),
  );
}

export function fullTime(app: App, run: MatchRun, next: () => void) {
  const s = run.s, info = run.info;
  show(
    title(tr('Koniec meczu')),
    h('div', { className: 'score' }, `${info.names[0]} ${s.score[0]} : ${s.score[1]} ${info.names[1]}`),
    ...[0, 1].filter((t) => tooFew(s, t)).map((t) => h('p', { className: 'sub' }, tr('Walkower: {0} ma mniej niż 7 zawodników', info.names[t]))),
    s.so && h('p', { className: 'sub' }, `${tr('Rzuty karne')} ${s.so.goals[0]}:${s.so.goals[1]}`),
    timeline(s, info.players),
    table(['', info.shorts[0], info.shorts[1]], statRows(s).map(([l, a, b]) => [l, a, b])),
    run.highlights.length > 0 && btn(tr('Obejrzyj gole ({0})', run.highlights.length), () => playAll(app, run.highlights, () => fullTime(app, run, next))),
    btn(tr('Dalej'), next, 'primary'),
  );
}

/** Goals and bookings in minute order, home team on the left, away on the right. */
function timeline(s: State, players: string[][]) {
  const events = [
    ...s.stats.goals.map((g) => ({ min: g.min, side: g.t, text: `⚽ ${players[g.og ? 1 - g.t : g.t][g.n]}${g.og ? ` (${tr('sam.')})` : ''}${g.pen ? ` (${tr('karny')})` : ''}` })),
    ...(s.stats.cards ?? []).map((c) => ({ min: c.min, side: c.t, text: `${c.red ? (c.second ? '🟨🟥' : '🟥') : '🟨'} ${players[c.t][c.n]}` })),
  ].sort((a, b) => a.min - b.min);
  if (!events.length) return null;
  return h('ul', { className: 'scorers' }, ...events.map((e) => h('li', { className: e.side ? 'away' : 'home' }, `${e.min}' ${e.text}`)));
}

/** From the pause menu: goals, cards and the match statistics so far. */
function matchReport(app: App, run: MatchRun) {
  const s = run.s, info = run.info;
  show(
    title(tr('Przebieg meczu'), `${info.names[0]} ${s.score[0]}:${s.score[1]} ${info.names[1]} — ${minute(s)}'`),
    timeline(s, info.players) ?? h('p', { className: 'sub' }, tr('Na razie bez goli i kartek.')),
    table(['', info.shorts[0], info.shorts[1]], statRows(s).map(([l, a, b]) => [l, a, b])),
    back(() => pauseMenu(app, run)),
  );
}

/** How to play: touch, keyboard and gamepad. */
export function controlsHelp(done: () => void) {
  const rows = (list: [string, Child][]) => table([tr('Akcja'), tr('Jak')], list, undefined, undefined, 'help');
  const pass = tr('PODANIE'), shot = tr('STRZAŁ');
  // The buttons on the pitch carry icons: show each beside its name.
  const marked = (text: string) => h('span', {}, ...text.split(new RegExp(`(${pass}|${shot})`)).flatMap((x) => (x === pass ? [actionIcon('pass'), x] : x === shot ? [actionIcon('shot'), x] : [x])));
  show(
    title(tr('Sterowanie'), tr('Sterujesz zawodnikiem ze strzałką ▼ — przełącza się sam na najbliższego piłki.')),
    h('h3', {}, tr('Dotyk')),
    rows([
      [tr('Ruch'), tr('Połóż palec w lewej części ekranu i przesuwaj — to drążek')],
      [tr('Podanie'), marked(tr('Krótko dotknij {0} — do kolegi w kierunku biegu', pass))],
      [tr('Strzał'), marked(tr('Przytrzymaj {0} — im dłużej, tym mocniej i wyżej', shot))],
      [tr('Wślizg'), marked(tr('{0} lub {1}, gdy nie masz piłki', pass, shot))],
      [tr('Aut'), marked(tr('Rzut rękami; przytrzymaj {0}, by rzucić dalej', shot))],
      [tr('Podkręcenie'), tr('Zaraz po kopnięciu: drążek w bok podkręca piłkę, do tyłu ją podnosi')],
      [tr('Pauza'), tr('Przycisk ⏸ w prawym górnym rogu')],
    ]),
    h('h3', {}, tr('Klawiatura')),
    rows([
      [tr('Gracz 1'), tr('Strzałki; Spacja lub Enter — podanie; M, prawy Shift lub prawy Ctrl — strzał')],
      [tr('Gracz 2'), tr('W A S D; F — podanie; G, lewy Shift lub lewy Ctrl — strzał')],
      [tr('Pauza'), tr('Esc lub P')],
    ]),
    h('h3', {}, tr('Pad')),
    rows([
      [tr('Ruch'), tr('Lewa gałka lub krzyżak')],
      [tr('Podanie'), 'A'],
      [tr('Strzał'), tr('B lub X (przytrzymaj)')],
      [tr('Pauza'), 'Start'],
    ]),
    back(done),
  );
}

function playAll(app: App, list: Highlight[], done: () => void, i = 0) {
  if (i >= list.length) return done();
  if (!playable(list[i])) return playAll(app, list, done, i + 1);
  app.playHighlight(list[i], () => playAll(app, list, done, i + 1));
}

export function highlightsScreen(app: App) {
  const list = highlights();
  show(
    title(tr('Najlepsze momenty'), list.length ? tr('Zapisane automatycznie po meczach') : tr('Brak zapisanych goli')),
    list.some(playable) && btn(tr('▶ Odtwórz wszystkie'), () => playAll(app, list, () => highlightsScreen(app)), 'primary'),
    h('ul', { className: 'list' }, ...list.map((x, i) => h('li', {},
      h('span', {}, x.title, !playable(x) && h('small', {}, ` (${tr('nie do odtworzenia')})`)),
      playable(x) && btn('▶', () => app.playHighlight(x, () => highlightsScreen(app))),
      btn('✕', () => { deleteHighlight(i); highlightsScreen(app); }, 'ghost'),
    ))),
    row(
      list.length > 0 && btn(tr('Eksportuj'), () => download('kickabout-highlights.json', list), 'ghost'),
      btn(tr('Importuj'), async () => {
        try {
          const data = await upload();
          if (!Array.isArray(data)) throw new Error();
          addHighlights(data as Highlight[]);
          highlightsScreen(app);
        } catch { toast(tr('To nie jest plik z momentami')); }
      }, 'ghost'),
    ),
    back(() => app.menu()),
  );
}

export function message(text: string, done: () => void) {
  show(title(text), btn(tr('OK'), done, 'primary'));
}

function online(app: App) {
  const o = options();
  const state = { address: savedServer(), team: TEAMS[0].id, club: false, voice: false, hidden: false, spectate: false, mode: 'quick', code: '', minutes: o.minutes, pitch: o.pitch, extraTime: o.extraTime, penalties: o.penalties };
  const draw = () => show(
    title(tr('Gra online'), tr('Obaj gracze łączą się z tym samym serwerem')),
    input(tr('Adres serwera'), state.address, (v) => { state.address = v; }, { placeholder: 'kickabout.oisis.pl', autocapitalize: 'off' }),
    select(tr('Twoja drużyna'), state.team, teamOptions(), (v) => { state.team = v; }),
    toggle(tr('Zagraj moim klubem online (nagrody, wymaga konta)'), state.club, (v) => { state.club = v; }),
    // Voice goes peer to peer (addresses are visible to the other phone): friends in a private room only.
    state.mode !== 'quick' && toggle(tr('Czat głosowy (gdy znajomy też go włączy)'), state.voice, (v) => { state.voice = v; }),
    // Fan zone on the website: quick matches are shown unless a player opts out; rooms only if the host allows it.
    state.mode === 'quick' && toggle(tr('Nie pokazuj mojego meczu w strefie kibica'), state.hidden, (v) => { state.hidden = v; }),
    state.mode === 'host' && toggle(tr('Pozwól oglądać w strefie kibica'), state.spectate, (v) => { state.spectate = v; }),
    select(tr('Tryb'), state.mode, [['quick', tr('Szybka gra — losowy przeciwnik')], ['host', tr('Załóż pokój dla znajomego')], ['join', tr('Dołącz do pokoju znajomego')]], (v) => { state.mode = v; draw(); }),
    state.mode === 'join' && input(tr('Kod pokoju'), state.code, (v) => { state.code = v.toUpperCase(); }, { maxLength: 4, autocapitalize: 'characters' }),
    // Both players propose a length; when they differ the server draws one of the two.
    select(tr('Długość meczu'), state.minutes, minuteOptions(), (v) => { state.minutes = v; }),
    state.mode !== 'join' && select(tr('Murawa'), state.pitch, pitchOptions(), (v) => { state.pitch = v; }),
    state.mode !== 'join' && toggle(tr('Dogrywka przy remisie'), state.extraTime, (v) => { state.extraTime = v; }),
    state.mode !== 'join' && toggle(tr('Rzuty karne przy remisie'), state.penalties, (v) => { state.penalties = v; }),
    h('p', { className: 'hint' }, tr('Murawę i zasady ustala gracz, który czekał pierwszy (założyciel pokoju). Gdy wybierzecie różną długość meczu, zostanie wylosowana jedna z dwóch.')),
    row(back(() => app.menu()), btn(tr('Połącz'), () => {
      if (!state.address.trim()) return toast(tr('Podaj adres serwera'));
      if (state.mode === 'join' && state.code.length !== 4) return toast(tr('Kod pokoju ma 4 litery'));
      // With `club` the server swaps in the player's online club (signed in by cookie or the app's token).
      const config = { team: team(state.team, customTeams()), club: state.club, voice: state.mode !== 'quick' && state.voice, hidden: state.hidden, spectate: state.mode === 'host' && state.spectate, minutes: state.minutes, pitch: choosePitch(state.pitch), extraTime: state.extraTime, penalties: state.penalties };
      const net = new Net(serverUrl(state.address), { room: state.mode === 'host' ? 'new' : state.mode === 'join' ? state.code : undefined, config, token: token() || undefined });
      net.onStart = () => { app.startMatch(onlineSpec(net)); app.startVoice(net); };
      app.startMatch({ ...makeSpec({ team: config.team, human: 1 }, { team: TEAMS[1], human: 0 }, o), net });
    }, 'primary')),
  );
  draw();
}

/** Fan zone: watch a live match. The server sends its copy of the state, then the players' inputs. */
export function watchMatch(app: App, id: string) {
  const net = new Net(liveServer(), { watch: id, config: {} });
  net.onStart = () => {
    const spec = onlineSpec(net);
    spec.watch = true;
    app.startMatch(spec, () => show(title(tr('Koniec meczu')), h('p', { className: 'sub' }, tr('Wybierz kolejny mecz z listy w strefie kibica.'))));
    app.run!.s = structuredClone(net.state!); // join where the match is now, not at kick-off
  };
  app.startMatch({ ...makeSpec({ team: TEAMS[0], human: 0 }, { team: TEAMS[1], human: 0 }, options()), net });
}

/** Both peers must build the same match from the server's config: presets only, validated input. */
function onlineSpec(net: Net) {
  const c = net.config, side = net.side;
  const { home, away, setup } = onlineMatch(c);
  if (c.minutesDrawn) toast(tr('Różne długości meczu — wylosowano {0} min', setup.minutes));
  const spec = makeSpec({ team: home, human: side === 0 ? 1 : 0 }, { team: away, human: side === 1 ? 1 : 0 }, { ...options(), autoReplay: false }, {}, net.seed);
  spec.setup = setup; // exactly what the other peer and the server simulate
  spec.net = net;
  return spec;
}
