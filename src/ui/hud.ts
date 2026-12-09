import { CARD_ORDER, CARD_TYPE_LABEL, CARDS, FORMS, MAG, MANA_MAX, RAGE_MAX, SKILLS, xpToNext } from '../sim/defs';
import { ELEMENT_NAME, ELEMENTS, resistPips } from '../sim/elements';
import { blocked } from '../sim/skills';
import type { Game, SkillId } from '../sim/types';

const gauge = (v: number, max: number, n = 12) => {
  const k = Math.max(0, Math.min(n, Math.round((v / Math.max(1, max)) * n)));
  return '■'.repeat(k) + '□'.repeat(n - k);
};

/** What the aim is pointing at, for the skill bar. */
export interface AimInfo { skill: SkillId; chance: number | null }

/** Terminal-style HUD: stats, skill bar, cards, log, level-up offer, status window, result. */
export class Hud {
  private readonly root = document.createElement('div');
  private readonly stats = this.panel('stats');
  private readonly cards = this.panel('cards');
  private readonly log = this.panel('log');
  private readonly skills = this.panel('skills');
  private readonly offer = this.panel('offer');
  private readonly sheet = this.panel('sheet hidden');
  private readonly result = this.panel('result');
  private seenLog = 0;
  sheetOpen = false;

  constructor(host: HTMLElement) {
    this.root.className = 'hud';
    host.appendChild(this.root);
  }

  private panel(cls: string): HTMLDivElement {
    const d = document.createElement('div');
    d.className = `panel ${cls}`;
    this.root.appendChild(d);
    return d;
  }

  render(g: Game, aim: AimInfo | null): void {
    const p = g.player, form = FORMS[g.form];
    const res = form.resource === 'ammo' ? `탄창 <span class="gauge ammo">${'●'.repeat(g.ammo)}${'○'.repeat(MAG - g.ammo)}</span> ${g.ammo}/${MAG}`
      : form.resource === 'rage' ? `분노 <span class="gauge rage">${gauge(g.rage, RAGE_MAX, 10)}</span> ${g.rage}`
        : `마나 <span class="gauge mana">${gauge(g.mana, MANA_MAX, 12)}</span> ${g.mana}`;
    const marks = [p.burn > 0 ? '<span class="fire">화상</span>' : '', p.poison > 0 ? `<span class="poison">중독 ${p.poison}</span>` : '', p.shocked ? '<span class="shock">감전</span>' : ''].filter(Boolean).join(' ');
    this.stats.innerHTML = `<span class="title">${form.name}</span><br>`
      + `체력 <span class="gauge hp">${gauge(p.hp, p.maxHp)}</span> ${Math.max(0, p.hp)}/${p.maxHp}<br>`
      + `${res}<br>`
      + `레벨 ${g.level} <span class="gauge xp">${gauge(g.xp, xpToNext(g.level), 10)}</span><br>`
      + `턴 ${g.round} · 적 ${g.units.filter((u) => !u.dead && u.kind !== 'player').length}${marks ? ` · ${marks}` : ''}`;

    this.skills.innerHTML = form.skills.map((s, i) => {
      const d = SKILLS[s], cd = g.cooldowns[s] ?? 0, no = blocked(g, s);
      const cls = ['skill', no ? 'cd' : '', aim?.skill === s ? 'aim' : ''].join(' ');
      const cost = d.cost?.mana ? ` ${d.cost.mana}마나` : d.cost?.rage ? ` ${d.cost.rage}분노` : '';
      const odds = aim?.skill === s && aim.chance !== null ? ` ${aim.chance}%` : '';
      return `<span class="${cls}"><span class="k">[${i + 1}]</span> ${d.name}${cd > 0 ? ` ${cd}` : ''}<span class="cost">${cost}</span>${odds}</span>`;
    }).join('') + `<span class="skill cd"><span class="k">[I]</span> 상태</span>`;

    const held = CARD_ORDER.filter((c) => g.cards[c] > 0);
    this.cards.classList.toggle('hidden', !held.length);
    this.cards.innerHTML = `<span class="title">카드</span><br>` + held.map((c) => `<div class="row"><span>${CARDS[c].name} ${'◆'.repeat(g.cards[c])}${'◇'.repeat(CARDS[c].max - g.cards[c])}</span><span class="type">${CARD_TYPE_LABEL[CARDS[c].type]}</span></div>`).join('');

    const lines = g.log.slice(-6);
    const fresh = g.log.length - this.seenLog;
    this.log.innerHTML = lines.map((l, i) => `<div class="${i >= lines.length - fresh ? 'new' : ''}">${l}</div>`).join('') || '&nbsp;';
    this.seenLog = g.log.length;

    if (g.offer) {
      this.offer.classList.remove('hidden');
      this.offer.innerHTML = `<span class="title">레벨 ${g.level}</span>` + g.offer.map((c, i) => {
        const d = CARDS[c], next = g.cards[c];
        return `<div class="pick"><span class="k">[${i + 1}]</span> ${d.name} ${next + 1} <span class="desc">· ${CARD_TYPE_LABEL[d.type]}</span><br><span class="desc">${d.ranks[next]}</span></div>`;
      }).join('');
    } else this.offer.classList.add('hidden');

    this.sheet.classList.toggle('hidden', !this.sheetOpen);
    if (this.sheetOpen) this.sheet.innerHTML = this.sheetHtml(g);

    if (g.over) {
      this.result.classList.remove('hidden');
      this.result.innerHTML = `${g.over === 'dead' ? '사망' : '층 정리'} · 턴 ${g.round} · [R]`;
    } else this.result.classList.add('hidden');
  }

  private sheetHtml(g: Game): string {
    const p = g.player, form = FORMS[g.form];
    const row = (k: string, v: string) => `<div class="row"><span>${k}</span><span>${v}</span></div>`;
    const bump = form.bump.dmg;
    return `<span class="title">상태 · ${form.name}</span>`
      + row('체력', `${Math.max(0, p.hp)}/${p.maxHp}`) + row('방어', `${p.armor}`) + row('명중', `${p.acc >= 0 ? '+' : ''}${p.acc}`)
      + row('회피', `${p.dodge}`) + row('치명', `${Math.round(p.crit * 100)}%`) + row('근접', `${bump[0]}~${bump[1]}`)
      + `<div class="sub">저항</div>`
      + ELEMENTS.filter((e) => e !== 'phys').map((e) => row(ELEMENT_NAME[e], resistPips(p.resist[e] ?? 0))).join('')
      + `<div class="sub">스킬</div>`
      + form.skills.map((s, i) => row(`[${i + 1}] ${SKILLS[s].name}`, SKILLS[s].short)).join('');
  }
}

/** Numbers that float up from a world point. */
export class FloatTexts {
  private readonly items: { el: HTMLDivElement; x: number; y: number; z: number; t: number }[] = [];
  constructor(private readonly host: HTMLElement) {}

  add(x: number, y: number, z: number, text: string, kind: string): void {
    const el = document.createElement('div');
    el.className = `float ${kind}`;
    el.textContent = text;
    this.host.appendChild(el);
    this.items.push({ el, x, y, z, t: 0 });
  }

  update(dt: number, project: (x: number, y: number, z: number) => { sx: number; sy: number }): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]!;
      it.t += dt;
      const { sx, sy } = project(it.x, it.y + it.t * 1.2, it.z);
      it.el.style.left = `${sx}px`;
      it.el.style.top = `${sy}px`;
      it.el.style.opacity = `${Math.max(0, 1 - Math.max(0, it.t - 0.5) / 0.4)}`;
      if (it.t > 0.9) { it.el.remove(); this.items.splice(i, 1); }
    }
  }
}
