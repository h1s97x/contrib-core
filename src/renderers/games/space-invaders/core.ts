import type { Board } from "../shared";

/** 1~3 HP，由贡献格热度档位换算（1→1、2→2、3/4→3）。 */
export type SpaceInvadersTier = 1 | 2 | 3;
export type SpaceInvadersKind = "drone" | "cluster" | "boss";

export type SpaceInvadersStage = {
  /** 剩余 HP 对应的精灵形态（3=boss、2=cluster、1=drone）。 */
  kind: SpaceInvadersKind;
  hp: SpaceInvadersTier;
  startFrame: number;
  endFrame: number;
};

export type SpaceInvadersEnemy = {
  key: string;
  x: number;
  y: number;
  column: number;
  row: number;
  tier: SpaceInvadersTier;
  kind: SpaceInvadersKind;
  hitFrames: number[];
  killFrame: number | null;
  stages: SpaceInvadersStage[];
};

export type SpaceInvadersBullet = {
  id: number;
  column: number;
  row: number;
  target: string;
  spawnFrame: number;
  impactFrame: number;
};

export type SpaceInvadersBurst = {
  frame: number;
  x: number;
  y: number;
  dead: boolean;
  lifetime: number;
  maxRadius: number;
  particles: number;
  /** 爆炸粒子的起始旋转角（弧度），由固定种子随机给出。 */
  angle: number;
};

export type SpaceInvadersSim = {
  totalFrames: number;
  enemies: SpaceInvadersEnemy[];
  bullets: SpaceInvadersBullet[];
  bursts: SpaceInvadersBurst[];
  /** 飞船横向轨道的折线压缩点（列坐标可带小数）。 */
  ship: { frame: number; x: number }[];
  kills: number;
  enemyCount: number;
  hitCount: number;
  totalHp: number;
  maxConcurrentBullets: number;
};

type Target = {
  key: string;
  column: number;
  row: number;
  tier: SpaceInvadersTier;
};

type MoveAction = { kind: "move"; column: number };
type FireAction = {
  kind: "fire";
  id: number;
  column: number;
  target: string;
};
type FinishAction = { kind: "finish" };
type PlanAction = MoveAction | FireAction | FinishAction;

type BulletFlight = {
  action: FireAction;
  progress: number;
};

type Phase = {
  shipX: number;
  bullets: BulletFlight[];
  impacts: FireAction[];
};

/**
 * 玩法参数对齐 space-invaders 的默认 motion：
 * 横移匀速、单次最多 10 帧、子弹飞 5 帧、两发最小间隔 2 帧、收尾 5 帧。
 * 20fps（50ms/帧）下即正常速度；4800 帧上限与参考项目默认值一致。
 */
export const SPACE_INVADERS_MOTION = {
  shipStep: 2,
  maxTravelFrames: 10,
  bulletFrames: 5,
  shotInterval: 2,
  tailFrames: 5,
} as const;

export const SPACE_INVADERS_MAX_FRAMES = 4800;
export const SPACE_INVADERS_SEED = 1;

/** 20px 格子对应的爆炸半径（参考项目按 16px 格 ×1.5 / ×0.6 标定）。 */
const BURST_DEAD_RADIUS = 30;
const BURST_HIT_RADIUS = 12;
const EXPLOSION_FRAMES = 6;

const kindOf = (hp: number): SpaceInvadersKind =>
  hp >= 3 ? "boss" : hp === 2 ? "cluster" : "drone";

const tierOfLevel = (level: number): SpaceInvadersTier =>
  Math.max(1, Math.min(3, Math.round(level))) as SpaceInvadersTier;

/** xorshift32：同一 seed 必得同一发射顺序与爆炸角度。 */
const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4_294_967_296;
  };
};

/** 按 seed 打散逐发列表（Fisher-Yates）。 */
const shuffled = (items: number[], seed: number): number[] => {
  const next = seededRandom(seed);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const a = result[i]!;
    const b = result[j]!;
    result[i] = b;
    result[j] = a;
  }
  return result;
};

/**
 * 生成逐发计划：每列出现次数恒等于该列总 HP；
 * 每次开火时动态挑该列 row 最大（最靠下）的存活目标，
 * 因此子弹沿列向上飞时必定命中第一个可见敌人，不会穿身。
 */
const buildPlan = (targets: Target[], seed: number): PlanAction[] => {
  const remaining = new Map<string, number>();
  const byColumn = new Map<number, Target[]>();
  for (const target of targets) {
    remaining.set(target.key, target.tier);
    const group = byColumn.get(target.column) ?? [];
    group.push(target);
    byColumn.set(target.column, group);
  }
  const order = [...byColumn.keys()].sort((a, b) => a - b);
  const shots: number[] = [];
  for (const column of order) {
    const count = (byColumn.get(column) ?? []).reduce(
      (sum, target) => sum + target.tier,
      0,
    );
    for (let i = 0; i < count; i++) shots.push(column);
  }
  const plan = shuffled(shots, seed);
  const actions: PlanAction[] = [];
  let current = -1;
  let id = 0;
  for (const column of plan) {
    if (column !== current) {
      actions.push({ kind: "move", column });
      current = column;
    }
    const victim = (byColumn.get(column) ?? [])
      .filter((target) => (remaining.get(target.key) ?? 0) > 0)
      .sort((a, b) => b.row - a.row)[0];
    if (!victim) continue;
    remaining.set(victim.key, (remaining.get(victim.key) ?? 1) - 1);
    actions.push({
      kind: "fire",
      id: id++,
      column,
      target: victim.key,
    });
  }
  actions.push({ kind: "finish" });
  return actions;
};

type Travel = { from: number; to: number; frame: number; total: number };
type Flying = { action: FireAction; born: number };

/**
 * 动作序列 → 逐帧时间线：横移与开火互斥（到位才开火），
 * 在飞子弹按最小间隔连续注入、不等前一颗命中，允许同屏多弹。
 */
const expand = (actions: PlanAction[], startColumn: number): Phase[] => {
  const params = SPACE_INVADERS_MOTION;
  const phases: Phase[] = [];
  let index = 0;
  let frame = 0;
  let shipX = startColumn;
  let travel: Travel | null = null;
  let flying: Flying[] = [];
  let lastShot = -params.shotInterval;
  let tail = 0;

  for (;;) {
    if (travel) {
      travel.frame += 1;
      const p = Math.min(1, travel.frame / travel.total);
      shipX = travel.from + (travel.to - travel.from) * p;
      if (travel.frame >= travel.total) {
        shipX = travel.to;
        travel = null;
      }
    }

    const impacts: FireAction[] = [];
    const still: Flying[] = [];
    for (const bullet of flying) {
      if (frame - bullet.born >= params.bulletFrames)
        impacts.push(bullet.action);
      else still.push(bullet);
    }
    flying = still;

    while (index < actions.length) {
      const action = actions[index]!;
      if (action.kind === "move") {
        if (travel) break;
        const from = shipX;
        const to = action.column;
        index += 1;
        if (Math.abs(to - from) < 1e-6) {
          shipX = to;
          continue;
        }
        const natural = Math.ceil(Math.abs(to - from) / params.shipStep);
        const total = Math.max(
          1,
          params.maxTravelFrames > 0
            ? Math.min(params.maxTravelFrames, natural)
            : natural,
        );
        travel = { from, to, frame: 0, total };
        break;
      }
      if (action.kind === "fire") {
        if (travel || frame - lastShot < params.shotInterval) break;
        flying.push({ action, born: frame });
        lastShot = frame;
        index += 1;
        break;
      }
      index += 1;
    }

    phases.push({
      shipX,
      bullets: flying.map((bullet) => ({
        action: bullet.action,
        progress: (frame - bullet.born) / params.bulletFrames,
      })),
      impacts,
    });
    frame += 1;

    if (
      index >= actions.length &&
      flying.length === 0 &&
      !travel &&
      frame < SPACE_INVADERS_MAX_FRAMES
    ) {
      tail += 1;
      if (tail > params.tailFrames) return phases;
    }
    if (frame >= SPACE_INVADERS_MAX_FRAMES) return phases;
  }
};

/** 去掉匀速横移折线中间的共线点，压缩 SMIL 位移关键帧。 */
const compressTrack = (
  raw: { frame: number; x: number }[],
): { frame: number; x: number }[] => {
  if (raw.length <= 2) return raw;
  const out = [raw[0]!];
  for (let i = 1; i < raw.length - 1; i++) {
    const a = out[out.length - 1]!;
    const b = raw[i]!;
    const c = raw[i + 1]!;
    const cross =
      (b.x - a.x) * (c.frame - b.frame) - (c.x - b.x) * (b.frame - a.frame);
    if (Math.abs(cross) > 1e-7) out.push(b);
  }
  out.push(raw[raw.length - 1]!);
  return out;
};

export const simulateSpaceInvaders = (board: Board): SpaceInvadersSim => {
  const targets: Target[] = [];
  const enemyByKey = new Map<string, SpaceInvadersEnemy>();
  for (let x = 0; x < board.w; x++) {
    for (let y = 0; y < board.h; y++) {
      const level = board.levels[x]?.[y] ?? 0;
      if (level <= 0) continue;
      const tier = tierOfLevel(level);
      const key = `${x}:${y}`;
      const enemy: SpaceInvadersEnemy = {
        key,
        x,
        y,
        column: x,
        row: y,
        tier,
        kind: kindOf(tier),
        hitFrames: [],
        killFrame: null,
        stages: [],
      };
      targets.push({ key, column: x, row: y, tier });
      enemyByKey.set(key, enemy);
    }
  }

  const actions = buildPlan(targets, SPACE_INVADERS_SEED);
  const phases = expand(actions, Math.floor(board.w / 2));
  const totalFrames = phases.length;

  const burstRandom = seededRandom(SPACE_INVADERS_SEED);
  const hpLeft = new Map<string, number>();
  for (const target of targets) hpLeft.set(target.key, target.tier);
  const bulletById = new Map<number, SpaceInvadersBullet>();
  const bullets: SpaceInvadersBullet[] = [];
  const bursts: SpaceInvadersBurst[] = [];
  const rawShip: { frame: number; x: number }[] = [];
  let maxConcurrentBullets = 0;
  let hitCount = 0;

  phases.forEach((phase, frameIndex) => {
    rawShip.push({ frame: frameIndex, x: phase.shipX });
    maxConcurrentBullets = Math.max(maxConcurrentBullets, phase.bullets.length);

    for (const flight of phase.bullets) {
      if (bulletById.has(flight.action.id)) continue;
      const enemy = enemyByKey.get(flight.action.target)!;
      const bullet: SpaceInvadersBullet = {
        id: flight.action.id,
        column: flight.action.column,
        row: enemy.row,
        target: flight.action.target,
        spawnFrame: frameIndex,
        impactFrame: frameIndex + SPACE_INVADERS_MOTION.bulletFrames,
      };
      bulletById.set(flight.action.id, bullet);
      bullets.push(bullet);
    }

    for (const impact of phase.impacts) {
      const enemy = enemyByKey.get(impact.target);
      if (!enemy) continue;
      const left = hpLeft.get(enemy.key) ?? 0;
      if (left <= 0) continue;
      const next = Math.max(0, left - 1);
      hpLeft.set(enemy.key, next);
      enemy.hitFrames.push(frameIndex);
      if (next === 0) enemy.killFrame = frameIndex;
      const bullet = bulletById.get(impact.id);
      if (bullet) bullet.impactFrame = frameIndex;
      hitCount += 1;

      const dead = left > 0 && next === 0;
      const particles = dead ? 9 : 4;
      let firstAngle = 0;
      for (let i = 0; i < particles; i++) {
        const angle = burstRandom() * Math.PI * 2;
        if (i === 0) firstAngle = angle;
      }
      bursts.push({
        frame: frameIndex,
        x: enemy.x,
        y: enemy.y,
        dead,
        lifetime: dead ? EXPLOSION_FRAMES : 3,
        maxRadius: dead ? BURST_DEAD_RADIUS : BURST_HIT_RADIUS,
        particles,
        angle: firstAngle,
      });
    }
  });

  // 按命中帧切出「剩余 HP 形态」阶段：3→boss、2→cluster、1→drone、0 隐藏。
  for (const enemy of targets.values()) {
    const placed = enemyByKey.get(enemy.key)!;
    let hp: number = enemy.tier;
    let start = 0;
    for (const hit of placed.hitFrames) {
      if (hit > start && hp > 0) {
        placed.stages.push({
          kind: kindOf(hp),
          hp: hp as SpaceInvadersTier,
          startFrame: start,
          endFrame: hit,
        });
      }
      hp = Math.max(0, hp - 1);
      start = hit;
    }
    if (hp > 0) {
      placed.stages.push({
        kind: kindOf(hp),
        hp: hp as SpaceInvadersTier,
        startFrame: start,
        endFrame: totalFrames,
      });
    }
  }

  const ship = compressTrack(rawShip);
  const last = rawShip[rawShip.length - 1];
  if (last && ship[ship.length - 1]!.frame < totalFrames) {
    ship.push({ frame: totalFrames, x: last.x });
  }

  const enemies = [...enemyByKey.values()];
  const kills = enemies.filter((enemy) => enemy.killFrame !== null).length;
  const totalHp = targets.reduce((sum, target) => sum + target.tier, 0);
  return {
    totalFrames,
    enemies,
    bullets,
    bursts,
    ship,
    kills,
    enemyCount: enemies.length,
    hitCount,
    totalHp,
    maxConcurrentBullets,
  };
};
