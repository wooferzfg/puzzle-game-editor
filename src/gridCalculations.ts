import _ from 'lodash';
import {
  ExitIssue,
  GridData,
  GridOverlapIssue,
  ObjectWithCoordinate,
  JsonFormat,
  ObjectType,
  RotationDirection,
  ExitCoordinate,
  PanPoint,
  CellCoordinate,
  ObjectData,
  GridSide
} from './types';

export const CELL_STEP = 34;

export const NEW_GRID_SIZE = 10;

export const getAllObjects = (grids: GridData[]): ObjectWithCoordinate[] => {
  const objects: ObjectWithCoordinate[] = [];

  grids.forEach((grid) => {
    grid.cells.forEach((row, rowIndex) => {
      row.forEach((cell, columnIndex) => {
        cell.objects.forEach((object) => {
          objects.push({
            gridName: grid.name,
            localCoordinate: { row: rowIndex, column: columnIndex },
            globalCoordinate: { row: grid.topY + rowIndex, column: grid.leftX + columnIndex },
            object,
          });
        });
      });
    });
  });

  return objects;
};

export const generateUniqueId = (
  objectType: ObjectType,
  grids: GridData[],
): string => generateIdFromUsedIds(
  objectType,
  new Set(getAllObjects(grids).map(({ object }) => object.id)),
);

const idKey = (prefix: string, number: number) => `${prefix}-${number}`;

const generateIdFromUsedIds = (objectType: ObjectType, usedIds: Set<string>): string => {
  const prefix = _.kebabCase(objectType);
  let number = 1;
  let candidate = idKey(prefix, number);
  while (usedIds.has(candidate)) {
    number += 1;
    candidate = idKey(prefix, number);
  }
  return candidate;
};

export const loadGridsFromJson = (jsonData: JsonFormat): GridData[] => {
  const entries = Object.entries(jsonData);
  const idsInJson = new Set<string>();

  entries.forEach(([, grid]) => {
    grid.cells.forEach((row) => row.forEach((cell) =>
      (cell.objects ?? []).forEach((object) => {
        if (object.id === undefined) return; // Objects whose ID doesn't matter don't have an ID in the JSON
        if (idsInJson.has(object.id)) throw new Error(`Duplicate object ID: ${object.id}`);
        idsInJson.add(object.id);
      }),
    ));
  });

  return entries.map(([name, grid]) => ({
    name,
    leftX: grid.leftX,
    topY: grid.topY,
    cells: grid.cells.map((row) => row.map((cell) => ({
      cellType: cell.cellType ?? 'Void',
      objects: (cell.objects ?? []).map((object) => {
        const id = object.id ?? generateIdFromUsedIds(object.type, idsInJson); // Assign IDs to objects that don't have one in the JSON, just for display purposes in the editor
        idsInJson.add(id);
        return { ...object, id };
      }),
    }))),
  }));
};

const getExits = (grids: GridData[]): ExitCoordinate[] => {
  const exits: ExitCoordinate[] = [];

  grids.forEach((grid) => {
    grid.cells.forEach((row, rowIndex) => {
      row.forEach((cell, columnIndex) => {
        cell.objects.forEach((object) => {
          if (object.type !== 'Exit') {
            return;
          }

          exits.push({
            gridName: grid.name,
            localCoordinate: { row: rowIndex, column: columnIndex },
            globalCoordinate: { row: grid.topY + rowIndex, column: grid.leftX + columnIndex },
            id: object.id,
            exitType: object.exitType!,
          });
        });
      });
    });
  });

  return exits;
};

const exitKey = (exit: ExitCoordinate) => (
  `${exit.gridName}:${exit.localCoordinate.row}:${exit.localCoordinate.column}:${exit.id}`
);

const parseExitKey = (exitKey: string) => {
  const [gridName, row, column, id] = exitKey.split(':');
  return { gridName, localCoordinate: { row: Number(row), column: Number(column) }, id };
};

export const analyzeExits = (grids: GridData[]) => {
  const exits = getExits(grids);
  const candidatePartnersByExit = new Map<ExitCoordinate, ExitCoordinate[]>();
  const issues: ExitIssue[] = [];
  const links = new Map<string, ExitCoordinate>();

  const attachedGridNamesByGridName = new Map<string, Set<string>>();
  grids.forEach((grid) => attachedGridNamesByGridName.set(grid.name, new Set()));

  exits.forEach((exit) => {
    const candidatePartners = exits.filter((other) => {
      if (other.gridName === exit.gridName) return false;
      const distance = taxicabDistance(exit.globalCoordinate, other.globalCoordinate);
      return distance === 1;
    });
    candidatePartnersByExit.set(exit, candidatePartners);
  });

  exits.forEach((exit) => {
    const candidatePartners = candidatePartnersByExit.get(exit) ?? [];
    if (candidatePartners.length === 0) {
      issues.push({
        exitCoordinate: exit,
        message: 'Exit has no valid partner exit.',
      });
      return;
    }
    if (candidatePartners.length > 1) {
      issues.push({
        exitCoordinate: exit,
        message: 'Exit has more than one valid partner exit.',
      });
      return;
    }

    const partner = candidatePartners[0];

    links.set(exitKey(exit), partner);
    attachedGridNamesByGridName.get(exit.gridName)!.add(partner.gridName);
    attachedGridNamesByGridName.get(partner.gridName)!.add(exit.gridName);

    if (exit.exitType !== partner.exitType) {
      issues.push({
        exitCoordinate: exit,
        message: `Exit type mismatch: ${exit.exitType} vs ${partner.exitType}.`,
      });
    }
  });

  return { links, issues, attachedGridNamesByGridName };
};

export const applyExitLinks = (grids: GridData[]) => {
  const result = _.cloneDeep(grids);
  const { links, issues, attachedGridNamesByGridName } = analyzeExits(result);

  links.forEach((partner, key) => {
    const { gridName, localCoordinate } = parseExitKey(key);
    const sourceGrid = result.find((grid) => grid.name === gridName);
    if (!sourceGrid) return;

    const sourceExit = findExit(sourceGrid, localCoordinate);
    if (!sourceExit) return;

    const exitDirection = getDirection(
      getGlobalCoordinate(sourceGrid, localCoordinate),
      partner.globalCoordinate
    );

    sourceExit.rotationDirection = exitDirection ?? 'up'; // This shouldn't happen, but fallback to avoid an error
    sourceExit.exitLevel = partner.gridName;

    const partnerGrid = result.find((grid) => grid.name === partner.gridName);
    if (partnerGrid) {
      const partnerExit = findExit(partnerGrid, partner.localCoordinate);
      if (partnerExit) {
        const oppositeDirection = getOppositeDirection(sourceExit.rotationDirection);
        partnerExit.rotationDirection = oppositeDirection;
        partnerExit.exitLevel = gridName;
      }
    }
  });

  return { grids: result, issues, attachedGridNamesByGridName };
};

const getOccupiedCellKeys = (grid: GridData): Set<string> => {
  const occupiedCells = new Set<string>();

  grid.cells.forEach((row, rowIndex) => {
    row.forEach((cell, columnIndex) => {
      if (cell.cellType === 'Excluded') {
        return;
      }

      const cellKey = `${grid.topY + rowIndex},${grid.leftX + columnIndex}`;
      occupiedCells.add(cellKey);
    });
  });

  return occupiedCells;
};

export const findGridOverlaps = (
  grids: GridData[],
): GridOverlapIssue[] => {
  const issues: GridOverlapIssue[] = [];
  for (let first = 0; first < grids.length; first += 1) {
    for (let second = first + 1; second < grids.length; second += 1) {
      const firstGridCellKeys = getOccupiedCellKeys(grids[first]);
      const secondGridCellKeys = getOccupiedCellKeys(grids[second]);
      if (Array.from(firstGridCellKeys).some((cell) => secondGridCellKeys.has(cell))) {
        issues.push({
          gridNames: [grids[first].name, grids[second].name],
          message: `${grids[first].name} overlaps ${grids[second].name}.`,
        });
      }
    }
  }
  return issues;
};

export const moveAttachedGrids = (
  grids: GridData[],
  startingGridName: string,
  rowDelta: number,
  columnDelta: number,
  attachedGridNamesByGridName: Map<string, Set<string>>,
) => {
  const updatedGrids = _.cloneDeep(grids);
  const visitedGridNames = new Set([startingGridName]);
  const pendingGridNames = Array.from(attachedGridNamesByGridName.get(startingGridName) ?? []);

  while (pendingGridNames.length > 0) {
    const gridName = pendingGridNames.shift()!;
    if (visitedGridNames.has(gridName)) continue;
    visitedGridNames.add(gridName);
    pendingGridNames.push(...Array.from(attachedGridNamesByGridName.get(gridName) ?? []));

    const grid = updatedGrids.find((item) => item.name === gridName);
    if (grid) {
      grid.topY += rowDelta;
      grid.leftX += columnDelta;
    }
  }
  return updatedGrids;
};

export function constrainPan(
  pan: PanPoint,
  grids: GridData[],
  zoom: number,
  viewportWidth: number,
  viewportHeight: number,
): PanPoint {
  if (viewportWidth <= 0 || viewportHeight <= 0) return pan;

  const minimumAmountOnScreen = CELL_STEP * zoom;
  let closestPan = pan;
  let closestDistance = Infinity;

  for (const grid of grids) {
    for (let row = 0; row < grid.cells.length; row += 1) {
      for (let column = 0; column < grid.cells[row].length; column += 1) {
        const cellX = (grid.leftX + column) * CELL_STEP * zoom;
        const cellY = (grid.topY + row) * CELL_STEP * zoom;
        const candidatePan = {
          x: Math.max(-cellX, Math.min(viewportWidth - minimumAmountOnScreen - cellX, pan.x)),
          y: Math.max(-cellY, Math.min(viewportHeight - minimumAmountOnScreen - cellY, pan.y)),
        };
        const distanceForCandidate = (candidatePan.x - pan.x) ** 2 + (candidatePan.y - pan.y) ** 2;
        if (distanceForCandidate < closestDistance) {
          closestPan = candidatePan;
          closestDistance = distanceForCandidate;
          if (distanceForCandidate === 0) return pan;
        }
      }
    }
  }
  return closestPan;
}

export const getSortedConnectionCandidates = (
  sourceGridName: string,
  sourceLocalCoordinate: CellCoordinate,
  gridObject: ObjectData,
  doorsAndWires: ObjectWithCoordinate[]
): ObjectWithCoordinate[] => {
  const sourceObject = doorsAndWires.find(
    (item) => item.gridName === sourceGridName
      && areCoordinatesMatching(item.localCoordinate, sourceLocalCoordinate)
      && item.object.id === gridObject.id,
  );
  if (sourceObject === undefined) {
    return doorsAndWires; // This shouldn't happen; just return the original list to avoid an error
  }

  const sortedDoorsAndWires = [...doorsAndWires].sort((first, second) => {
    const firstDistance = taxicabDistance(
      first.globalCoordinate,
      sourceObject.globalCoordinate
    );
    const secondDistance = taxicabDistance(
      second.globalCoordinate,
      sourceObject.globalCoordinate
    );
    return firstDistance - secondDistance;
  });
  return sortedDoorsAndWires;
};

export const taxicabDistance = (
  a: CellCoordinate,
  b: CellCoordinate,
): number => {
  return Math.abs(a.row - b.row) + Math.abs(a.column - b.column);
};

export const getObjectsAtCell = (grid: GridData, coordinate: CellCoordinate): ObjectData[] => {
  return grid.cells[coordinate.row][coordinate.column].objects;
};

const findExit = (grid: GridData, coordinate: CellCoordinate): ObjectData | undefined => {
  return getObjectsAtCell(grid, coordinate).find((object) => object.type === 'Exit');
};

const getDirection = (from: CellCoordinate, to: CellCoordinate): RotationDirection | null => {
  const rowDifference = to.row - from.row;
  const columnDifference = to.column - from.column;
  if (rowDifference === -1 && columnDifference === 0) return 'up';
  if (rowDifference === 1 && columnDifference === 0) return 'down';
  if (rowDifference === 0 && columnDifference === -1) return 'left';
  if (rowDifference === 0 && columnDifference === 1) return 'right';
  return null;
};

const getOppositeDirection = (direction: RotationDirection): RotationDirection => {
  switch (direction) {
    case 'up': return 'down';
    case 'down': return 'up';
    case 'left': return 'right';
    case 'right': return 'left';
  }
};

export const getGlobalCoordinate = (grid: GridData, coordinate: CellCoordinate): CellCoordinate => {
  return {
    row: grid.topY + coordinate.row,
    column: grid.leftX + coordinate.column,
  };
};

export const areCoordinatesMatching = (
  a: CellCoordinate,
  b: CellCoordinate,
): boolean => {
  return a.row === b.row && a.column === b.column;
};

export const getNewGridLeftX = (
  selectedGrid: GridData,
  newGridWidth: number,
  sideToAttachTo: GridSide
): number => {
  if (sideToAttachTo === 'left') {
    return selectedGrid.leftX - newGridWidth;
  }
  if (sideToAttachTo === 'right') {
    return selectedGrid.leftX + selectedGrid.cells[0].length;
  }
  return selectedGrid.leftX;
}

export const getNewGridTopY = (
  selectedGrid: GridData,
  newGridHeight: number,
  sideToAttachTo: GridSide
): number => {
  if (sideToAttachTo === 'top') {
    return selectedGrid.topY - newGridHeight;
  }
  if (sideToAttachTo === 'bottom') {
    return selectedGrid.topY + selectedGrid.cells.length;
  }
  return selectedGrid.topY;
};
