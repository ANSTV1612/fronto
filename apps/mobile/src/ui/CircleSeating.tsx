import { getNext, isActive, type Player, type PlayerId, type RotationDirection } from '@fronto/shared';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import { haptic } from '../haptics';
import { Avatar, Txt } from './kit';
import { colors } from './theme';

const ACircle = Animated.createAnimatedComponent(Circle);

export interface CircleProps {
  order: PlayerId[];
  players: Player[];
  direction: RotationDirection;
  meId: PlayerId;
  size: number;
  /** Mode édition (hôte) : glisser-déposer + échange par tapotement. */
  editable?: boolean;
  onReorder?: (order: PlayerId[]) => void;
  highlight?: { holder?: PlayerId | null; next?: PlayerId | null; active?: PlayerId | null };
  /** Animation de comète de `from` vers `to` (mini-carte du passage). */
  comet?: { from: PlayerId; to: PlayerId } | null;
  avatarSize?: number;
  showNames?: boolean;
}

/**
 * Table ronde vue de dessus. Le joueur local est placé en bas ; en sens horaire,
 * le joueur suivant apparaît à SA GAUCHE (à gauche de l'écran), comme dans la réalité.
 */
export function CircleSeating({ order, players, direction, meId, size, editable, onReorder, highlight, comet, avatarSize, showNames = true }: CircleProps) {
  const n = Math.max(order.length, 1);
  const myIdx = Math.max(0, order.indexOf(meId));
  const R = size / 2 - (avatarSize ?? 56) / 2 - 22;
  const cx = size / 2;
  const cy = size / 2;
  const av = avatarSize ?? (n > 8 ? 44 : 56);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const slot = (i: number) => {
    const theta = Math.PI / 2 + ((i - myIdx) * 2 * Math.PI) / n;
    return { x: cx + R * Math.cos(theta), y: cy + R * Math.sin(theta), theta };
  };

  // Anneau animé indiquant le sens de rotation.
  const dash = useSharedValue(0);
  useEffect(() => {
    dash.value = 0;
    dash.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear }), -1);
  }, [dash, direction]);
  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: (direction === 'CLOCKWISE' ? -1 : 1) * dash.value * 36 }));

  const [selected, setSelected] = useState<PlayerId | null>(null);

  const move = (id: PlayerId, toIdx: number) => {
    const from = order.indexOf(id);
    if (from < 0 || from === toIdx) return;
    const next = [...order];
    next.splice(from, 1);
    next.splice(toIdx, 0, id);
    haptic('select');
    onReorder?.(next);
  };

  const nearestSlot = (x: number, y: number) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      const s = slot(i);
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Defs>
          <SvgGrad id="table" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#2C2355" />
            <Stop offset="1" stopColor="#1A1438" />
          </SvgGrad>
        </Defs>
        <Circle cx={cx} cy={cy} r={R - av / 2 - 10} fill="url(#table)" stroke={colors.border} strokeWidth={2} />
        <ACircle cx={cx} cy={cy} r={R} stroke={colors.violet} strokeOpacity={0.8} strokeWidth={4} strokeDasharray="4 14" strokeLinecap="round" fill="none" animatedProps={ringProps} />
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: cy - 30, alignItems: 'center' }} pointerEvents="none">
        <Txt size={13} color={colors.textMute} center>
          {direction === 'CLOCKWISE' ? '↻ sens horaire' : '↺ sens antihoraire'}
        </Txt>
        <Txt size={12} color={colors.textMute} center>
          on passe à sa {direction === 'CLOCKWISE' ? 'gauche' : 'droite'}
        </Txt>
      </View>
      {comet ? <Comet from={slot(order.indexOf(comet.from))} to={slot(order.indexOf(comet.to))} cx={cx} cy={cy} R={R} direction={direction} /> : null}
      {order.map((id, i) => {
        const p = byId.get(id);
        if (!p) return null;
        const s = slot(i);
        return (
          <Seat
            key={id}
            p={p}
            x={s.x}
            y={s.y}
            size={av}
            me={id === meId}
            editable={!!editable}
            selected={selected === id}
            showName={showNames}
            badge={highlight?.holder === id ? '📱' : highlight?.next === id ? '➜' : undefined}
            active={highlight?.active === id}
            onTap={() => {
              if (!editable) return;
              if (!selected) setSelected(id);
              else if (selected === id) setSelected(null);
              else {
                // échange des deux places
                const a = order.indexOf(selected);
                const b = order.indexOf(id);
                const next = [...order];
                [next[a], next[b]] = [next[b]!, next[a]!];
                haptic('select');
                onReorder?.(next);
                setSelected(null);
              }
            }}
            onDrop={(x, y) => move(id, nearestSlot(x, y))}
          />
        );
      })}
    </View>
  );
}

function Seat({
  p,
  x,
  y,
  size,
  me,
  editable,
  selected,
  badge,
  active,
  showName,
  onTap,
  onDrop,
}: {
  p: Player;
  x: number;
  y: number;
  size: number;
  me: boolean;
  editable: boolean;
  selected: boolean;
  badge?: string;
  active?: boolean;
  showName: boolean;
  onTap: () => void;
  onDrop: (x: number, y: number) => void;
}) {
  const tx = useSharedValue(x);
  const ty = useSharedValue(y);
  const sc = useSharedValue(1);
  const dragging = useRef(false);
  const pos = useRef({ x, y });
  useEffect(() => {
    pos.current = { x, y };
    if (!dragging.current) {
      tx.value = withSpring(x, { damping: 15, stiffness: 140 });
      ty.value = withSpring(y, { damping: 15, stiffness: 140 });
    }
  }, [x, y, tx, ty]);
  useEffect(() => {
    sc.value = active ? withRepeat(withTiming(1.12, { duration: 600 }), -1, true) : withSpring(selected ? 1.15 : 1);
  }, [active, selected, sc]);

  const cbs = useRef({ onDrop, onTap });
  cbs.current = { onDrop, onTap };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => editable,
        onMoveShouldSetPanResponder: (_, g) => editable && Math.abs(g.dx) + Math.abs(g.dy) > 6,
        onPanResponderGrant: () => {
          dragging.current = false;
        },
        onPanResponderMove: (_, g) => {
          if (Math.abs(g.dx) + Math.abs(g.dy) > 6) {
            if (!dragging.current) haptic('select');
            dragging.current = true;
            sc.value = withSpring(1.2);
          }
          tx.value = pos.current.x + g.dx;
          ty.value = pos.current.y + g.dy;
        },
        onPanResponderRelease: (_, g) => {
          if (dragging.current) {
            cbs.current.onDrop(pos.current.x + g.dx, pos.current.y + g.dy);
            sc.value = withSpring(1);
            tx.value = withSpring(pos.current.x);
            ty.value = withSpring(pos.current.y);
            dragging.current = false;
          } else cbs.current.onTap();
        },
        onPanResponderTerminate: () => {
          dragging.current = false;
          tx.value = withSpring(pos.current.x);
          ty.value = withSpring(pos.current.y);
          sc.value = withSpring(1);
        },
      }),
    [editable, sc, tx, ty],
  );
  const a = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value - size / 2 - 20 }, { translateY: ty.value - size / 2 }, { scale: sc.value }],
    zIndex: sc.value > 1.1 ? 10 : 1,
  }));
  const gone = !isActive(p) || p.presence === 'DISCONNECTED_GRACE';
  return (
    <Animated.View {...responder.panHandlers} style={[{ position: 'absolute', left: 0, top: 0, width: size + 40, alignItems: 'center' }, a]}>
      <Pressable accessibilityLabel={`${p.nickname}${me ? ' (toi)' : ''}`} disabled={!editable} onPress={editable ? undefined : onTap}>
        <Avatar emoji={p.avatar} color={p.color} size={size} ring={me || selected} dim={gone} />
      </Pressable>
      {badge ? (
        <View style={{ position: 'absolute', right: 8, top: -6, backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 5 }}>
          <Txt size={14}>{badge}</Txt>
        </View>
      ) : null}
      {showName ? (
        <Txt size={12} weight={me ? 'bold' : 'medium'} numberOfLines={1} center style={{ marginTop: 2, maxWidth: size + 40 }} color={me ? '#fff' : colors.textDim}>
          {me ? 'Toi' : p.nickname}
        </Txt>
      ) : null}
    </Animated.View>
  );
}

/** Comète lumineuse qui voyage de `from` à `to` le long du cercle, dans le sens de rotation. */
function Comet({ from, to, cx, cy, R, direction }: { from: { theta: number }; to: { theta: number }; cx: number; cy: number; R: number; direction: RotationDirection }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1);
  }, [t, from.theta, to.theta]);
  let d = to.theta - from.theta;
  // en coordonnées écran (y vers le bas), le sens horaire = angle croissant
  if (direction === 'CLOCKWISE') while (d <= 0) d += Math.PI * 2;
  else while (d >= 0) d -= Math.PI * 2;
  const a = useAnimatedStyle(() => {
    const th = from.theta + d * t.value;
    return { opacity: t.value < 0.95 ? 1 : 0, transform: [{ translateX: cx + R * Math.cos(th) - 9 }, { translateY: cy + R * Math.sin(th) - 9 }, { scale: 0.7 + Math.sin(t.value * Math.PI) * 0.8 }] };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFD60A', shadowColor: '#FFD60A', shadowOpacity: 1, shadowRadius: 12, elevation: 10, zIndex: 20 }, a]} />;
}

/** Résumé textuel des voisins du joueur local. */
export function neighborsText(order: PlayerId[], players: Player[], meId: PlayerId, direction: RotationDirection) {
  const name = (id: PlayerId | null) => players.find((p) => p.id === id)?.nickname ?? '—';
  const left = getNext(order, meId, 'CLOCKWISE', players);
  const right = getNext(order, meId, 'COUNTER_CLOCKWISE', players);
  const next = getNext(order, meId, direction, players);
  return { left: name(left), right: name(right), next: name(next) };
}
