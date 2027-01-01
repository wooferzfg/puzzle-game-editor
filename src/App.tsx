import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import _ from 'lodash';
import 'react-contexify/dist/ReactContexify.css';
import { CopyToClipboard } from 'react-copy-to-clipboard';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { Cell } from './Cell';
import {
  ActionType,
  CellCoordinate,
  CellState,
  CellType,
  ExitType,
  GridData,
  GridState,
  JsonFormat,
  LaserColor,
  ObjectType,
  RotationDirection,
  actionTypes,
  cellTypes,
  doorTypes,
  laserColoredObjectTypes,
  objectTypes,
  rotatableObjectTypes,
  switchAndWireTypes,
  wireTypes,
  CreatureType,
  ObjectWithCoordinate,
  START_GRID_NAME,
  HoverCell,
  PanStart,
  ObjectData,
  GridSide
} from './types';
import { exportFile, loadFile } from './Storage';
import {
  analyzeExits,
  applyExitLinks,
  findGridOverlaps,
  generateUniqueId,
  getAllObjects,
  loadGridsFromJson,
  moveAttachedGrids,
  CELL_STEP,
  constrainPan,
  getObjectsAtCell,
  areCoordinatesMatching,
  getNewGridLeftX,
  getNewGridTopY,
  NEW_GRID_SIZE,
  getGlobalCoordinate
} from './gridCalculations';

const emptyGrid = (width: number, height: number): GridState =>
  Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({
      cellType: 'Void' as CellType,
      objects: [],
    })),
  );

function App() {
  const [selectedButton, setSelectedButton] = useState<CellType | ObjectType | ActionType>('Void');
  const [grids, setGrids] = useState<GridData[]>([
    { name: START_GRID_NAME, cells: emptyGrid(NEW_GRID_SIZE, NEW_GRID_SIZE), leftX: 0, topY: 0 },
  ]);
  const [selectedGridName, setSelectedGridName] = useState(START_GRID_NAME);
  const [gridStack, setGridStack] = useState<GridData[][]>([]);
  const [mouseDownOnCell, setMouseDownOnCell] = useState<CellCoordinate | null>(null);
  const [objectIdsBeingMoved, setObjectIdsBeingMoved] = useState<string[]>([]);
  const [hoverCell, setHoverCell] = useState<HoverCell | null>(null);
  const [highlightedCells, setHighlightedCells] = useState<ObjectWithCoordinate[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const panStart = useRef<PanStart>({ mousePoint: { x: 0, y: 0 }, panPoint: { x: 0, y: 0 } });
  const viewportRef = useRef<HTMLDivElement>(null);

  const selectedGrid = grids.find((grid) => grid.name === selectedGridName);

  const attachedGridNamesByGridName = useMemo(
    () => analyzeExits(grids).attachedGridNamesByGridName,
    [grids],
  );

  const exitIssues = useMemo(
    () => analyzeExits(grids).issues,
    [grids],
  );
  const overlapIssues = useMemo(() => findGridOverlaps(grids), [grids]);
  const allObjects = useMemo(() => getAllObjects(grids), [grids]);
  const doorAndWireObjects = useMemo(
    () =>
      allObjects.filter(
        ({ object }) => doorTypes.includes(object.type) || wireTypes.includes(object.type),
      ),
    [allObjects],
  );

  const updateGrids = (updater: (previousGrids: GridData[]) => GridData[]) => {
    setGrids((previousGrids) => {
      setGridStack((stack) => [...stack, _.cloneDeep(previousGrids)]);
      const updatedGrids = updater(_.cloneDeep(previousGrids));
      cleanConnections(updatedGrids);
      return applyExitLinks(updatedGrids).grids;
    });
  };

  const undoLastMove = () => {
    if (gridStack.length === 0) return;
    const restoredGrids = gridStack[gridStack.length - 1];
    setGrids(_.cloneDeep(restoredGrids));

    // Undoing an add or rename can remove the selected grid
    if (!restoredGrids.some((grid) => grid.name === selectedGridName)) {
      setSelectedGridName(START_GRID_NAME);
    }

    setGridStack((stack) => stack.slice(0, -1));
  };

  const cleanConnections = (newGrids: GridData[]) => {
    const allObjectIds = new Set(
      getAllObjects(newGrids).map(({ object }) => object.id),
    );
    newGrids.forEach((grid) => {
      grid.cells.forEach((row) => {
        row.forEach((cell) => {
          cell.objects.forEach((object) => {
            if (object.connectedObjectIds) {
              object.connectedObjectIds = object.connectedObjectIds.filter(
                (objectId) => allObjectIds.has(objectId),
              );
            }
          });
        });
      });
    });
  };

  const updateSelectedGrid = (newCells: GridState) => {
    updateGrids((previous) =>
      previous.map((grid) =>
        grid.name === selectedGridName
          ? { ...grid, cells: newCells }
          : grid,
      ),
    );
  };

  const handleCellUpdate = (
    gridName: string,
    row: number,
    column: number,
  ) => {
    if (gridName !== selectedGridName) return;
    const grid = grids.find((item) => item.name === gridName);
    if (!grid) return;

    const existingObject = getObjectsAtCell(grid, { row, column }).find(
      (gridObject) => gridObject.type === selectedButton,
    );
    if (existingObject) {
      handleRemoveObject({ row, column }, existingObject.id);
      return;
    }

    const newGrid = _.cloneDeep(grid.cells);
    if (cellTypes.includes(selectedButton as CellType)) {
      newGrid[row][column].cellType = selectedButton as CellType;
    } else {
      const objectType = selectedButton as ObjectType;
      newGrid[row][column].objects.push({
        type: objectType,
        rotationDirection: rotatableObjectTypes.includes(objectType)
          ? 'up'
          : undefined,
        id: generateUniqueId(objectType, grids),
        connectedObjectIds: switchAndWireTypes.includes(objectType)
          ? []
          : undefined,
        laserColor: laserColoredObjectTypes.includes(objectType)
          ? 'red'
          : undefined,
        countdownValue: objectType === 'Countdown' ? null : undefined,
        creatureType:
          objectType === 'Creature' ? 'Line of Sight' : undefined,
        exitLevel: objectType === 'Exit' ? '' : undefined,
        exitType: objectType === 'Exit' ? 'together' : undefined,
      });
      newGrid[row][column].objects = _.sortBy(
        newGrid[row][column].objects,
        (gridObject) => _.indexOf(objectTypes, gridObject.type),
      );
    }
    updateSelectedGrid(newGrid);
  };

  const handleMouseDown = (
    event: React.MouseEvent<HTMLDivElement>,
    gridName: string,
    row: number,
    column: number,
  ) => {
    if (event.button !== 0) return;
    if (gridName !== selectedGridName) return;
    setMouseDownOnCell({ row, column });
    if (selectedButton === 'Move Object') {
      setObjectIdsBeingMoved(
        getObjectsAtCell(selectedGrid!, { row, column })
          .filter((object) => object.type !== 'Floor')
          .map((object) => object.id),
      );
    } else {
      handleCellUpdate(gridName, row, column);
    }
  };

  const handleMouseEnter = (gridName: string, row: number, column: number) => {
    if (gridName !== selectedGridName) return;
    if (
      mouseDownOnCell &&
      (mouseDownOnCell.row !== row || mouseDownOnCell.column !== column)
    ) {
      if (selectedButton === 'Move Object') {
        handleMoveObjects(
          objectIdsBeingMoved,
          mouseDownOnCell,
          { row, column },
        );
      } else {
        handleCellUpdate(gridName, row, column);
      }
      setMouseDownOnCell({ row, column });
    }
    setHoverCell({ gridName, localCoordinate: { row, column } });
  };

  const handleMouseUp = () => {
    setMouseDownOnCell(null);
  };

  const handleRemoveObject = (
    { row, column }: CellCoordinate,
    idToRemove: string,
  ) => {
    if (!selectedGrid) return;
    const newGrid = _.cloneDeep(selectedGrid.cells);
    newGrid[row][column].objects = newGrid[row][column].objects.filter(
      (object) => object.id !== idToRemove,
    );
    updateSelectedGrid(newGrid);
  };

  const handleMoveObjects = (
    ids: string[],
    previous: CellCoordinate,
    next: CellCoordinate,
  ) => {
    if (!selectedGrid) return;
    const newGrid = _.cloneDeep(selectedGrid.cells);
    const previousObjects = newGrid[previous.row][previous.column].objects;
    const objectsToMove = previousObjects.filter((object) =>
      ids.includes(object.id),
    );
    const movedTypes = objectsToMove.map((object) => object.type);
    newGrid[previous.row][previous.column].objects = previousObjects.filter(
      (object) => !ids.includes(object.id),
    );
    newGrid[next.row][next.column].objects = newGrid[next.row][next.column]
      .objects
      .filter((object) => !movedTypes.includes(object.type))
      .concat(objectsToMove);
    updateSelectedGrid(newGrid);
  };

  const updateObject = (
    coordinate: CellCoordinate,
    id: string,
    updater: (object: ObjectData) => void,
  ) => {
    if (!selectedGrid) return;
    const newGrid = _.cloneDeep(selectedGrid.cells);
    const object = newGrid[coordinate.row][coordinate.column].objects.find(
      (item) => item.id === id,
    );
    if (object) updater(object);
    updateSelectedGrid(newGrid);
  };

  const handleSetRotation = (
    coordinate: CellCoordinate,
    id: string,
    direction: RotationDirection,
  ) => updateObject(coordinate, id, (object) => {
    object.rotationDirection = direction;
  });

  const handleSetCreatureType = (
    coordinate: CellCoordinate,
    id: string,
    creatureType: CreatureType,
  ) => updateObject(coordinate, id, (object) => {
    object.creatureType = creatureType;
  });

  const handleSetExitType = (
    coordinate: CellCoordinate,
    id: string,
    exitType: ExitType,
  ) => updateObject(coordinate, id, (object) => {
    object.exitType = exitType;
  });

  const handleSetLaserColor = (
    coordinate: CellCoordinate,
    id: string,
    laserColor: LaserColor,
  ) => updateObject(coordinate, id, (object) => {
    object.laserColor = laserColor;
  });

  const handleSetCountdownValue = (
    coordinate: CellCoordinate,
    id: string,
    countdownValue: number | null,
  ) => updateObject(coordinate, id, (object) => {
    object.countdownValue = countdownValue;
  });

  const handleSetExitLevel = (
    _coordinate: CellCoordinate,
    _id: string,
    _exitLevel: string,
  ) => {
    toast.info('Exit destinations are derived automatically.');
  };

  const handleConnect = (
    _coordinate: CellCoordinate,
    idToUpdate: string,
    otherObjectId: string,
  ) => {
    updateGrids((previous) => {
      const result = _.cloneDeep(previous);
      const all = getAllObjects(result);
      const other = all.find(({ object }) => object.id === otherObjectId);
      if (!other) return result;

      if (doorTypes.includes(other.object.type)) {
        all.forEach(({ object }) => {
          if (object.connectedObjectIds) {
            object.connectedObjectIds = _.without(
              object.connectedObjectIds,
              otherObjectId,
            );
          }
        });
      }
      const source = all.find(({ object }) => object.id === idToUpdate);
      if (source?.object.connectedObjectIds) {
        source.object.connectedObjectIds = _.uniq([
          ...source.object.connectedObjectIds,
          otherObjectId,
        ]);
      }
      cleanConnections(result);
      return result;
    });
  };

  const handleDisconnect = (
    _coordinate: CellCoordinate,
    idToUpdate: string,
    otherObjectId: string,
  ) => {
    updateGrids((previous) => {
      const result = _.cloneDeep(previous);
      getAllObjects(result).forEach(({ object }) => {
        if (object.id === idToUpdate && object.connectedObjectIds) {
          object.connectedObjectIds = _.without(
            object.connectedObjectIds,
            otherObjectId,
          );
        }
      });
      return result;
    });
  };

  const loadGridFromJson = useCallback((jsonData: JsonFormat) => {
    const loaded = loadGridsFromJson(jsonData);

    if (loaded.length === 0) {
      toast.error('The loaded level has no grids.');
      return;
    }
    setGrids(loaded);
    setSelectedGridName(START_GRID_NAME);
    setGridStack([]);
  }, []);

  const loadLevelFromFile = async () => {
    try {
      const parsed = JSON.parse(await loadFile()) as JsonFormat;
      loadGridFromJson(parsed);
      toast.success('Loaded level from JSON');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? `Could not load level: ${error.message}` : 'Could not load level');
    }
  };

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const levelName = urlParams.get('level');
    if (levelName) {
      import(`../public/levels/${levelName}.json`)
        .then((result) => {
          loadGridFromJson(result.default as JsonFormat);
          toast.success(`Loaded level: ${levelName}`);
        })
        .catch(() => toast.error(`Failed to load level: ${levelName}`));
    }
  }, [loadGridFromJson]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) return;
      event.preventDefault();
      setSpacePressed(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpacePressed(false);
    };
    const handleBlur = () => {
      setSpacePressed(false);
      setIsPanning(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    setHighlightedCells([]);

    if (!hoverCell) return;

    const grid = grids.find((item) => item.name === hoverCell.gridName);
    if (!grid) return;

    const hoveredObjectIds = getObjectsAtCell(grid, hoverCell.localCoordinate)
      .map((object) => object.id);

    setHighlightedCells(
      allObjects.filter(({ object }) => {
        if (hoveredObjectIds.includes(object.id)) return false; // Don't highlight the hovered cell itself

        const connectedFromHoverCell = hoveredObjectIds.some((id) =>
          allObjects.some(
            (candidate) =>
              candidate.object.id === id &&
              candidate.object.connectedObjectIds?.includes(object.id),
          ),
        );
        const connectedToHoverCell = hoveredObjectIds.some((id) =>
          object.connectedObjectIds?.includes(id),
        );
        return connectedFromHoverCell || connectedToHoverCell;
      }),
    );
  }, [hoverCell, grids, allObjects]);

  const buildJsonData = (): JsonFormat => {
    const result: JsonFormat = {};
    grids.forEach((grid) => {
      result[grid.name] = {
        leftX: grid.leftX,
        topY: grid.topY,
        cells: grid.cells.map((row) =>
          row.map((cell) => ({
            cellType: cell.cellType === 'Void' ? undefined : cell.cellType,
            objects: cell.objects.length
              ? cell.objects.map((object) => {
                  if (!doorTypes.includes(object.type) && !wireTypes.includes(object.type)) {
                    return _.omit(object, 'id') as any;
                  }
                  return object;
                })
              : undefined,
          })),
        ),
      };
    });
    return result;
  };

  const stringGridState = JSON.stringify(buildJsonData());

  const hasValidationIssues = exitIssues.length > 0 || overlapIssues.length > 0;

  const resizeSelectedGrid = (
    side: GridSide,
    sizeChange: 1 | -1,
    resizeCells: (cells: GridState) => void,
  ) => {
    const rowDelta = side === 'top' ? -sizeChange : side === 'bottom' ? sizeChange : 0;
    const columnDelta = side === 'left' ? -sizeChange : side === 'right' ? sizeChange : 0;

    updateGrids((previous) => {
      const result = moveAttachedGrids(
        previous,
        selectedGridName,
        rowDelta,
        columnDelta,
        attachedGridNamesByGridName,
      );
      const grid = result.find((item) => item.name === selectedGridName)!;
      resizeCells(grid.cells);
      if (side === 'top') grid.topY += rowDelta;
      if (side === 'left') grid.leftX += columnDelta;
      return result;
    });
  };

  const emptyCell = (): CellState => ({ cellType: 'Void', objects: [] });

  const addRow = (position: 'top' | 'bottom') => {
    if (!selectedGrid) return;
    resizeSelectedGrid(position, 1, (cells) => {
      const newRow = Array.from({ length: cells[0].length }, emptyCell);
      if (position === 'top') cells.unshift(newRow);
      else cells.push(newRow);
    });
  };

  const removeRow = (position: 'top' | 'bottom') => {
    if (!selectedGrid || selectedGrid.cells.length <= 1) return;
    resizeSelectedGrid(position, -1, (cells) => {
      if (position === 'top') cells.shift();
      else cells.pop();
    });
  };

  const addColumn = (position: 'left' | 'right') => {
    if (!selectedGrid) return;
    resizeSelectedGrid(position, 1, (cells) => cells.forEach((row) => {
      if (position === 'left') row.unshift(emptyCell());
      else row.push(emptyCell());
    }));
  };

  const removeColumn = (position: 'left' | 'right') => {
    if (!selectedGrid || selectedGrid.cells[0].length <= 1) return;
    resizeSelectedGrid(position, -1, (cells) => cells.forEach((row) => {
      if (position === 'left') row.shift();
      else row.pop();
    }));
  };

  const moveGrid = (rowDelta: number, columnDelta: number) => {
    if (!selectedGrid) return;
    updateGrids((previous) => {
      const grid = previous.find((item) => item.name === selectedGridName)!;
      grid.topY += rowDelta;
      grid.leftX += columnDelta;
      return moveAttachedGrids(
        previous,
        selectedGridName,
        rowDelta,
        columnDelta,
        attachedGridNamesByGridName,
      );
    });
  };

  const addGrid = (sideToAttachTo: GridSide) => {
    if (!selectedGrid) return;
    const name = prompt(`Name for grid to add to ${sideToAttachTo}:`);
    if (!name || grids.some((grid) => grid.name === name)) {
      if (name) toast.error('Grid names must be unique');
      return;
    }
    const newGridWidth = NEW_GRID_SIZE;
    const newGridHeight = NEW_GRID_SIZE;
    updateGrids((previous) => [
      ...previous,
      {
        name,
        leftX: getNewGridLeftX(selectedGrid, newGridWidth, sideToAttachTo),
        topY: getNewGridTopY(selectedGrid, newGridHeight, sideToAttachTo),
        cells: emptyGrid(newGridWidth, newGridHeight),
      },
    ]);
    setSelectedGridName(name);
  };

  const renameGrid = () => {
    if (!selectedGrid || selectedGrid.name === START_GRID_NAME) return;
    const name = prompt('New grid name:', selectedGrid.name);
    if (!name || name === START_GRID_NAME) return;
    if (grids.some((grid) => grid.name === name)) {
      toast.error('Grid names must be unique.');
      return;
    }
    updateGrids((previous) =>
      previous.map((grid) =>
        grid.name === selectedGridName ? { ...grid, name } : grid,
      ),
    );
    setSelectedGridName(name);
  };

  const deleteGrid = () => {
    if (!selectedGrid || selectedGrid.name === START_GRID_NAME) return;
    updateGrids((previous) =>
      previous.filter((grid) => grid.name !== selectedGridName),
    );
    setSelectedGridName(START_GRID_NAME);
  };

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => Math.min(
        1,
        Math.max(0.25, current * (event.deltaY < 0 ? 1.1 : 0.9)),
      ));
    };
    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const keepCellVisible = () => {
      const { width, height } = viewport.getBoundingClientRect();
      setPan((current) => constrainPan(current, grids, zoom, width, height));
    };
    keepCellVisible();
    const observer = new ResizeObserver(keepCellVisible);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [grids, zoom]);

  const handleViewportMouseDown = (
    event: React.MouseEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 1 && !(event.button === 0 && spacePressed)) return;
    event.preventDefault();
    event.stopPropagation();
    setIsPanning(true);
    panStart.current = {
      mousePoint: { x: event.clientX, y: event.clientY },
      panPoint: pan
    };
  };

  const handleViewportMouseMove = (
    event: React.MouseEvent<HTMLDivElement>,
  ) => {
    if (!isPanning) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const nextPan = {
      x: panStart.current.panPoint.x + event.clientX - panStart.current.mousePoint.x,
      y: panStart.current.panPoint.y + event.clientY - panStart.current.mousePoint.y,
    };
    const { width: viewportWidth, height: viewportHeight } = viewport.getBoundingClientRect();
    setPan(constrainPan(nextPan, grids, zoom, viewportWidth, viewportHeight));
  };

  useEffect(() => {
    const handleWindowMouseUp = () => {
      handleMouseUp();
      setIsPanning(false);
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  }, []);

  const allButtons: (CellType | ObjectType | ActionType)[] =
    _.concat(cellTypes, objectTypes, actionTypes);

  return (
    <div className="main-container" onMouseUp={handleMouseUp}>
      <ToastContainer />
      <div className="sidebar">
        <label>
          <div className="grid-select-container">
            <select
              className="grid-select"
              value={selectedGridName}
              onChange={(event) => setSelectedGridName(event.target.value)}
            >
              {grids.map((grid) => (
                <option key={grid.name} value={grid.name}>
                  {grid.name}
                </option>
              ))}
            </select>
            <button
              disabled={selectedGridName === START_GRID_NAME}
              onClick={renameGrid}
            >
              Rename
            </button>
            <button
              disabled={selectedGridName === START_GRID_NAME}
              onClick={deleteGrid}
            >
              Delete
            </button>
          </div>
        </label>
        {_.chunk(allButtons, 2).map((buttonsChunk, index) => (
          <div className="sidebar-row" key={index}>
            {buttonsChunk.map((button) => (
              <button
                key={button}
                onClick={() => setSelectedButton(button)}
                style={{
                  backgroundColor:
                    selectedButton === button ? 'lightblue' : 'white',
                }}
              >
                {button}
              </button>
            ))}
          </div>
        ))}
        <div className="config-buttons">
          <div className="config-buttons-row">
            <div className="label-with-buttons small">
              <span>Top:</span>
              <button onClick={() => addRow('top')}>+</button>
              <button onClick={() => removeRow('top')}>-</button>
            </div>
            <div className="label-with-buttons small">
              <span>Bottom:</span>
              <button onClick={() => addRow('bottom')}>+</button>
              <button onClick={() => removeRow('bottom')}>-</button>
            </div>
          </div>
          <div className="config-buttons-row">
            <div className="label-with-buttons small">
              <span>Left:</span>
              <button onClick={() => addColumn('left')}>+</button>
              <button onClick={() => removeColumn('left')}>-</button>
            </div>
            <div className="label-with-buttons small">
              <span>Right:</span>
              <button onClick={() => addColumn('right')}>+</button>
              <button onClick={() => removeColumn('right')}>-</button>
            </div>
          </div>
          <div className="config-buttons-row">
            <div className="label-with-buttons large">
              <span>Move:</span>
              <button onClick={() => moveGrid(-1, 0)}>Up</button>
              <button onClick={() => moveGrid(1, 0)}>Down</button>
              <button onClick={() => moveGrid(0, -1)}>Left</button>
              <button onClick={() => moveGrid(0, 1)}>Right</button>
            </div>
          </div>
          <div className="config-buttons-row">
            <div className="label-with-buttons large">
              <span>Add:</span>
              <button onClick={() => addGrid('top')}>Top</button>
              <button onClick={() => addGrid('bottom')}>Bottom</button>
              <button onClick={() => addGrid('left')}>Left</button>
              <button onClick={() => addGrid('right')}>Right</button>
            </div>
          </div>
          <div className="config-buttons-row">
            <button disabled={gridStack.length === 0} onClick={undoLastMove}>Undo</button>
          </div>
          {hasValidationIssues && (
            <div className="validation-errors">
              {[...exitIssues.map((issue) => issue.message), ...overlapIssues.map((issue) => issue.message)]
                .filter((message, index, messages) => messages.indexOf(message) === index)
                .map((message) => <div key={message}>{message}</div>)}
            </div>
          )}
          <div className="config-buttons-row">
            <CopyToClipboard
              text={hasValidationIssues ? '' : stringGridState}
              onCopy={() => {
                toast.success('Copied to clipboard');
              }}
            >
              <button disabled={hasValidationIssues}>Save to Clipboard</button>
            </CopyToClipboard>
          </div>
          <div className="config-buttons-row">
            <button
              disabled={hasValidationIssues}
              onClick={() => {
                exportFile(stringGridState, 'level.json');
              }}
            >
              Save to File
            </button>
          </div>
          <div className="config-buttons-row">
            <button onClick={loadLevelFromFile}>Load from File</button>
          </div>
        </div>
      </div>
      <div
        ref={viewportRef}
        className={`viewport ${isPanning ? 'panning' : ''}`}
        onMouseDownCapture={handleViewportMouseDown}
        onMouseMove={handleViewportMouseMove}
        onMouseUp={() => setIsPanning(false)}
      >
        <div
          className="level-world"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {grids.map((grid) => {
            const overlapIssue = overlapIssues.find((issue) =>
              issue.gridNames.includes(grid.name),
            );
            return (
              <div
                key={grid.name}
                className={`grid ${grid.name === selectedGridName ? 'grid-selected' : 'grid-faded'} ${overlapIssue ? 'grid-overlap' : ''}`}
                style={{
                  left: grid.leftX * CELL_STEP,
                  top: grid.topY * CELL_STEP,
                }}
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  if (grid.name !== selectedGridName) {
                    event.stopPropagation();
                    setSelectedGridName(grid.name);
                  }
                }}
              >
                {grid.cells.map((row, rowIndex) => (
                  <div className="grid-row" key={rowIndex}>
                    {row.map((cell, columnIndex) => {
                      const exitIssue = exitIssues.find(
                        (item) =>
                          item.exitCoordinate.gridName === grid.name &&
                          areCoordinatesMatching(item.exitCoordinate.localCoordinate, { row: rowIndex, column: columnIndex })
                      );
                      const isHighlighted = highlightedCells.some(
                        (item) =>
                          item.gridName === grid.name &&
                          areCoordinatesMatching(item.localCoordinate, { row: rowIndex, column: columnIndex }),
                      );
                      return (
                        <Cell
                          key={`${rowIndex}-${columnIndex}`}
                          localCoordinate={{ row: rowIndex, column: columnIndex }}
                          globalCoordinate={getGlobalCoordinate(grid, { row: rowIndex, column: columnIndex })}
                          gridName={grid.name}
                          isActive={grid.name === selectedGridName}
                          onSelect={() => setSelectedGridName(grid.name)}
                          cellType={cell.cellType}
                          objects={cell.objects}
                          isHighlighted={isHighlighted}
                          exitIssueMessage={exitIssue?.message}
                          onMouseDown={(event) =>
                            handleMouseDown(
                              event,
                              grid.name,
                              rowIndex,
                              columnIndex,
                            )
                          }
                          onMouseEnter={() =>
                            handleMouseEnter(
                              grid.name,
                              rowIndex,
                              columnIndex,
                            )
                          }
                          onRemoveObject={handleRemoveObject}
                          onSetRotation={handleSetRotation}
                          onSetCreatureType={handleSetCreatureType}
                          onSetExitLevel={handleSetExitLevel}
                          onSetExitType={handleSetExitType}
                          onSetLaserColor={handleSetLaserColor}
                          onSetCountdownValue={handleSetCountdownValue}
                          onConnect={handleConnect}
                          onDisconnect={handleDisconnect}
                          doorsAndWires={doorAndWireObjects}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default App;
