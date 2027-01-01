import _ from 'lodash';
import { ReactNode } from "react";

export type CellType = 'Void' | 'Excluded';
export const cellTypes: CellType[] = ['Void', 'Excluded'];
type JsonCellType = Exclude<CellType, 'Void'>;

export type ObjectType = 'Floor' | 'Wall' | 'Conveyor' | 'Box' | 'Player' | 'Player Two' | 'Door' | 'Button' | 'Platform' | 'Arrow Block' | 'Arrow Button' | 'And Wire' | 'Or Wire' | 'Not Wire' | 'Emitter' | 'Reflector' | 'Receiver' | 'Goal' | 'Barrier' | 'Countdown' | 'Creature' | 'Ball' | 'Exit' | 'Post Goal Platform' | 'Post Goal Door';
export const objectTypes: ObjectType[] = ['Floor', 'Wall', 'Conveyor', 'Box', 'Door', 'Button', 'Platform', 'Arrow Block', 'Arrow Button', 'And Wire', 'Or Wire', 'Not Wire', 'Emitter', 'Reflector', 'Receiver', 'Goal', 'Barrier', 'Countdown', 'Creature', 'Ball', 'Exit', 'Post Goal Platform', 'Post Goal Door', 'Player', 'Player Two'];
export const switchTypes: ObjectType[] = ['Button', 'Arrow Button', 'Receiver'];
export const wireTypes: ObjectType[] = ['And Wire', 'Or Wire', 'Not Wire'];
export const switchAndWireTypes: ObjectType[] = _.concat(switchTypes, wireTypes);
export const doorTypes: ObjectType[] = ['Door', 'Platform'];
export const rotatableObjectTypes: ObjectType[] = ['Conveyor', 'Arrow Block', 'Arrow Button', 'Emitter', 'Reflector', 'Creature'];
export const laserColoredObjectTypes: ObjectType[] = ['Emitter', 'Receiver'];
export type ActionType = 'Move Object';
export const actionTypes: ActionType[] = ['Move Object'];

export type CreatureType = 'Line of Sight' | 'Flinger';
export const creatureTypes: CreatureType[] = ['Line of Sight', 'Flinger'];

export type RotationDirection = 'up' | 'right' | 'down' | 'left';
export const rotationDirections: RotationDirection[] = ['up', 'right', 'down', 'left'];

export const countdownValues = [null, 1, 2, 3, 4, 5];

export type LaserColor = 'red' | 'blue';

export type ExitType = 'separate' | 'together';

export const START_GRID_NAME = 'start';

export interface ObjectData {
  type: ObjectType;
  id: string;
  rotationDirection?: RotationDirection;
  connectedObjectIds?: string[];
  laserColor?: LaserColor;
  countdownValue?: number | null;
  creatureType?: CreatureType;
  exitLevel?: string;
  exitType?: ExitType;
}

interface JsonObjectData extends Omit<ObjectData, 'id'> {
  id?: string;
}

export interface ObjectWithCoordinate {
  object: ObjectData;
  localCoordinate: CellCoordinate;
  gridName: string;
  globalCoordinate: CellCoordinate;
}

export interface CellState {
  cellType: CellType,
  objects: ObjectData[],
}

interface JsonCellState {
  cellType?: JsonCellType,
  objects?: JsonObjectData[];
}

export interface CellCoordinate {
  row: number;
  column: number;
}

export type GridState = CellState[][];

export type JsonGridState = JsonCellState[][];

export interface JsonGridData {
  cells: JsonGridState;
  topY: number;
  leftX: number;
}

export interface JsonFormat {
  [gridName: string]: JsonGridData;
}

export interface GridData {
  name: string;
  cells: GridState;
  topY: number;
  leftX: number;
}

export interface ExitCoordinate {
  gridName: string;
  localCoordinate: CellCoordinate;
  globalCoordinate: CellCoordinate;
  id: string;
  exitType: 'separate' | 'together';
}

export interface ExitIssue {
  exitCoordinate: ExitCoordinate;
  message: string;
}

export interface GridOverlapIssue {
  gridNames: [string, string];
  message: string;
}

export interface CellProps {
  localCoordinate: CellCoordinate;
  globalCoordinate: CellCoordinate;
  gridName: string;
  isActive: boolean;
  onSelect: () => void;
  cellType: CellType;
  objects: ObjectData[];
  isHighlighted: boolean;
  exitIssueMessage?: string;
  onMouseDown: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  onMouseEnter: () => void;
  onRemoveObject: (coordinate: CellCoordinate, id: string) => void;
  onSetRotation: (coordinate: CellCoordinate, id: string, direction: RotationDirection) => void;
  onSetCreatureType: (coordinate: CellCoordinate, id: string, creatureType: CreatureType) => void;
  onSetLaserColor: (coordinate: CellCoordinate, id: string, laserColor: LaserColor) => void;
  onSetCountdownValue: (coordinate: CellCoordinate, id: string, countdownValue: number | null) => void;
  onSetExitLevel: (coordinate: CellCoordinate, id: string, exitLevel: string) => void;
  onSetExitType: (coordinate: CellCoordinate, id: string, exitType: ExitType) => void;
  onConnect: (coordinate: CellCoordinate, id: string, doorOrWireId: string) => void;
  onDisconnect: (coordinate: CellCoordinate, id: string, doorOrWireId: string) => void;
  doorsAndWires: ObjectWithCoordinate[];
}

export interface CellContextMenuProps {
  menuId: string;
  objects: ObjectData[];
  hideAll: () => void;
  doorsAndWires: ObjectWithCoordinate[];
  sourceGlobalCoordinate: CellCoordinate;
}

export interface ContextMenuItemClickProps {
  localCoordinate: CellCoordinate;
  globalCoordinate: CellCoordinate;
  onRemoveObject: (coordinate: CellCoordinate, id: string) => void;
  onSetRotation: (coordinate: CellCoordinate, id: string, direction: RotationDirection) => void;
  onSetCreatureType: (coordinate: CellCoordinate, id: string, creatureType: CreatureType) => void;
  onSetLaserColor: (coordinate: CellCoordinate, id: string, laserColor: LaserColor) => void;
  onSetCountdownValue: (coordinate: CellCoordinate, id: string, countdownValue: number | null) => void;
  onSetExitLevel: (coordinate: CellCoordinate, id: string, exitLevel: string) => void;
  onSetExitType: (coordinate: CellCoordinate, id: string, exitType: ExitType) => void;
  onConnect: (coordinate: CellCoordinate, id: string, doorOrWireId: string) => void;
  onDisconnect: (coordinate: CellCoordinate, id: string, doorOrWireId: string) => void;
}

export interface GridObjectProps {
  objectData: ObjectData;
}

export interface TooltipProps {
  children: ReactNode;
  tooltipContent: ReactNode;
}

export interface PanPoint {
  x: number;
  y: number;
}

export interface PanStart {
  mousePoint: PanPoint;
  panPoint: PanPoint;
}

export interface HoverCell {
  gridName: string;
  localCoordinate: CellCoordinate;
}

export type GridSide = 'top' | 'bottom' | 'left' | 'right';
