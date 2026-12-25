import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import type { GestureResponderHandlers } from 'react-native';
import { useApp } from '../state/AppState';
import { Label } from './ui';
import { useDragScroll } from './DragScroll';
import { dragPlacement } from '../core/groups';

type HandleProps = GestureResponderHandlers & { accessibilityActions: { name: string; label: string }[]; onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => void };

export function DragHandle({ label, handlers, disabled }: { label: string; handlers: HandleProps; disabled: boolean }) {
  const { colors } = useApp();
  return <View {...handlers} accessible accessibilityRole="adjustable" accessibilityLabel={`Reorder ${label}`} accessibilityHint="Drag vertically to reorder. Accessibility actions move one position." accessibilityState={{ disabled }} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 8, borderColor: colors.border, opacity: disabled ? 0.4 : 1 }}><Label bold muted>Move</Label></View>;
}

type ReorderItemProps = {
  id: string; index: number; length: number; disabled: boolean;
  start: (id: string, pageY: number) => void; move: (dy: number, pageY: number) => void; finish: () => void; cancel: () => void;
  accessibleMove: (from: number, to: number) => void; children: (handle: HandleProps) => React.ReactNode;
};
// Keep the native responder instance stable while its callbacks use the current props.
class ReorderItem extends React.Component<ReorderItemProps> {
  private responder = PanResponder.create({
    onStartShouldSetPanResponder: () => !this.props.disabled,
    onMoveShouldSetPanResponder: () => !this.props.disabled,
    onPanResponderGrant: event => this.props.start(this.props.id, event.nativeEvent.pageY),
    onPanResponderMove: (_, gesture) => this.props.move(gesture.dy, gesture.moveY),
    onPanResponderRelease: () => this.props.finish(),
    onPanResponderTerminationRequest: () => false,
    onPanResponderTerminate: () => this.props.cancel(),
  });
  render() {
    const { index, length, disabled, accessibleMove, children } = this.props;
    return children({ ...this.responder.panHandlers, accessibilityActions: [
    ...(index > 0 ? [{ name: 'decrement', label: 'Move up' }] : []),
    ...(index < length - 1 ? [{ name: 'increment', label: 'Move down' }] : []),
  ], onAccessibilityAction: event => {
    if (disabled) return;
    if (event.nativeEvent.actionName === 'increment' && index < length - 1) accessibleMove(index, index + 1);
    if (event.nativeEvent.actionName === 'decrement' && index > 0) accessibleMove(index, index - 1);
  } });
  }
}

export function ReorderList<T extends { id: string }>({ items, render, disabled, onReorder, onDragging }: {
  items: T[]; render: (item: T, handle: HandleProps) => React.ReactNode; disabled: boolean;
  onReorder: (ids: string[]) => void; onDragging: (dragging: boolean) => void;
}) {
  const { colors, locked } = useApp();
  const scroll = useDragScroll();
  const scrollRef = useRef(scroll);
  const movement = useRef({ dy: 0, scrollOffset: 0 });
  const layouts = useRef(new Map<string, { y: number; height: number }>());
  const drag = useRef<{ id: string; ids: string[]; target: number; tops: number[] } | null>(null);
  const [visual, setVisual] = useState<{ id: string; dy: number; target: number } | null>(null);
  const draggingCallback = useRef(onDragging);
  useLayoutEffect(() => { scrollRef.current = scroll; draggingCallback.current = onDragging; }, [scroll, onDragging]);
  function cancel() { drag.current = null; setVisual(null); scrollRef.current?.end(); draggingCallback.current(false); }
  useEffect(() => {
    if (locked && drag.current) { drag.current = null; setVisual(null); scrollRef.current?.end(); draggingCallback.current(false); }
  }, [locked]);
  useEffect(() => () => { if (drag.current) { scrollRef.current?.end(); draggingCallback.current(false); } }, []);
  function reorder(ids: string[], from: number, to: number) {
    if (from === to) return;
    const reordered = [...ids]; const [id] = reordered.splice(from, 1); reordered.splice(to, 0, id);
    onReorder(reordered);
  }
  function start(id: string, pageY: number) {
    if (items.some(item => !layouts.current.has(item.id))) return;
    const ids = items.map(item => item.id); const target = ids.indexOf(id);
    drag.current = { id, ids, target, tops: ids.map(itemId => layouts.current.get(itemId)!.y) };
    movement.current = { dy: 0, scrollOffset: 0 };
    scrollRef.current?.begin(pageY, offset => { movement.current.scrollOffset = offset; updatePosition(movement.current.dy + offset); });
    setVisual({ id, dy: 0, target }); onDragging(true);
  }
  function move(dy: number, pageY: number) {
    movement.current.dy = dy; scrollRef.current?.move(pageY);
    updatePosition(dy + movement.current.scrollOffset);
  }
  function updatePosition(dy: number) {
    const active = drag.current; if (!active) return;
    const from = active.ids.indexOf(active.id);
    const position = dragPlacement(active.tops, from, dy);
    active.target = position.target; setVisual({ id: active.id, ...position });
  }
  function finish() {
    const active = drag.current; cancel();
    if (active) reorder(active.ids, active.ids.indexOf(active.id), active.target);
  }
  return <View style={{ gap: 12 }}>{items.map((item, index) => <View key={item.id} onLayout={event => layouts.current.set(item.id, event.nativeEvent.layout)} style={{ zIndex: visual?.id === item.id ? 2 : 0, transform: [{ translateY: visual?.id === item.id ? visual.dy : 0 }], opacity: visual?.id === item.id ? 0.85 : 1, borderWidth: 2, borderRadius: 10, borderColor: visual && visual.id !== item.id && visual.target === index ? colors.accent : 'transparent' }}>
    <ReorderItem id={item.id} index={index} length={items.length} disabled={disabled || items.length < 2} start={start} move={move} finish={finish} cancel={cancel} accessibleMove={(from, to) => reorder(items.map(i => i.id), from, to)}>{handle => render(item, handle)}</ReorderItem>
  </View>)}</View>;
}
