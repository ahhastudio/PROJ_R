import { CARD_ORDER, CARD_TYPE_LABEL, CARDS, SKILL_ORDER, SKILLS, xpToNext } from '../sim/defs';
import type { Game, SkillId } from '../sim/types';

const gauge = (v: number, max: number, n = 12) => {
  const k = Math.max(0, Math.min(n, Math.round((v / Math.max(1, max)) * n)));
  return '■'.repeat(k) + '□'.repeat(n - k);
};

/** Terminal-style HUD: stats, skill bar, cards, log, level-up offer, result. */
export class Hud {
  private readonly root = document.createElement('div');
  private readonly stats = this.panel('stats');
  private readonly cards = this.panel('cards');
  private readonly log = this.panel('log');
  private readonly skills = this.panel('skills');
  private readonly offer = this.panel('offer');
  private readonly result = this.panel('result');
  private seenLog = 0;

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

  render(g: Game, aiming: SkillId | null): void {
    const p = g.player;
    this.stats.innerHTML = `<span class="title">클론 · 마법사</span><br>`
      + `HP <span class="gauge hp">${gauge(p.hp, p.maxHp)}</span> ${Math.max(0, p.hp)}/${p.maxHp}<br>`
      + `LV ${g.level} <span class="gauge xp">${gauge(g.xp, xpToNext(g.level), 10)}</span><br>`
      + `턴 ${g.round} · 적 ${g.units.filter((u) => !u.dead && u.kind !== 'player').length}`;

    this.skills.innerHTML = SKILL_ORDER.map((s) => {
      const d = SKILLS[s], cd = g.cooldowns[s];
      const cls = ['skill', cd > 0 ? 'cd' : '', aiming === s ? 'aim' : ''].join(' ');
      return `<span class="${cls}"><span class="k">[${d.key}]</span> ${d.name}${cd > 0 ? ` ${cd}` : ''}</span>`;
    }).join('') + `<span class="skill cd"><span class="k">[4]</span> ——</span>`;

    const held = CARD_ORDER.filter((c) => g.cards[c] > 0);
    this.cards.innerHTML = `<span class="title">카드</span><br>` + (held.length
      ? held.map((c) => `<div class="row"><span>${CARDS[c].name} ${'◆'.repeat(g.cards[c])}${'◇'.repeat(CARDS[c].max - g.cards[c])}</span><span class="type">${CARD_TYPE_LABEL[CARDS[c].type]}</span></div>`).join('')
      : '<span class="type">—</span>');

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

    if (g.over) {
      this.result.classList.remove('hidden');
      this.result.innerHTML = `${g.over === 'dead' ? '사망' : '층 정리'} · 턴 ${g.round} · [R]`;
    } else this.result.classList.add('hidden');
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
