import _ from 'lodash';
import React from 'react';
import { createPortal } from 'react-dom';
import { useContextMenu } from 'react-contexify';
import 'react-contexify/dist/ReactContexify.css';
import { CellContextMenu } from './CellContextMenu';
import { ContextMenuItemClickProps, CellProps, CellType, ObjectData } from './types';
import { GridObject } from './GridObject';
import { Tooltip } from './Tooltip';

export function Cell({
  localCoordinate,
  globalCoordinate,
  isActive,
  onSelect,
  cellType,
  objects,
  isHighlighted,
  exitIssueMessage,
  onMouseDown,
  onMouseEnter,
  onRemoveObject,
  onSetRotation,
  onSetCreatureType,
  onSetExitLevel,
  onSetExitType,
  onSetLaserColor,
  onSetCountdownValue,
  onConnect,
  onDisconnect,
  doorsAndWires,
}: CellProps) {
  const menuId = React.useId();
  const { show, hideAll } = useContextMenu({ id: menuId });
  const callbacks = React.useRef({
    onRemoveObject, onSetRotation, onSetCreatureType, onSetExitLevel,
    onSetExitType, onSetLaserColor, onSetCountdownValue, onConnect, onDisconnect,
  });
  callbacks.current = {
    onRemoveObject, onSetRotation, onSetCreatureType, onSetExitLevel,
    onSetExitType, onSetLaserColor, onSetCountdownValue, onConnect, onDisconnect,
  };

  const handleContextMenu = (event: React.MouseEvent) => {
    if (!isActive) {
      onSelect();
    }
    if (objects.length === 0) {
      return;
    }
    event.preventDefault();

    const props: ContextMenuItemClickProps = {
      localCoordinate,
      globalCoordinate,
      onRemoveObject: (...args) => callbacks.current.onRemoveObject(...args),
      onSetRotation: (...args) => callbacks.current.onSetRotation(...args),
      onSetCreatureType: (...args) => callbacks.current.onSetCreatureType(...args),
      onSetExitLevel: (...args) => callbacks.current.onSetExitLevel(...args),
      onSetExitType: (...args) => callbacks.current.onSetExitType(...args),
      onSetLaserColor: (...args) => callbacks.current.onSetLaserColor(...args),
      onSetCountdownValue: (...args) => callbacks.current.onSetCountdownValue(...args),
      onConnect: (...args) => callbacks.current.onConnect(...args),
      onDisconnect: (...args) => callbacks.current.onDisconnect(...args),
    };
    show({
      event,
      props,
    });
  };

  const getColor = (type: CellType) => {
    switch (type) {
      case 'Void':
        return '#654321'; // dark brown
      case 'Excluded':
        return '#000000'; // black
      default:
        throw new Error(`Unknown cell type: ${type}`);
    }
  };

  const getTooltipText = (object: ObjectData) => {
    const connectedObjectText = (
      _.isNil(object.connectedObjectIds) || _.isEmpty(object.connectedObjectIds)
      ? ''
      : `=> ${object.connectedObjectIds.join(', ')}`
    );
    const exitLevelText = object.exitLevel ? ` => ${object.exitLevel} [${object.exitType}]` : '';
    return `${object.id} ${connectedObjectText} ${exitLevelText}`;
  }

  const getHoverTooltip = () => {
    if (_.isEmpty(objects) && !exitIssueMessage) {
      return null;
    }
    return (
      <>
        {objects.map((object) => <div key={object.id}>{getTooltipText(object)}</div>)}
        {exitIssueMessage && <div>{exitIssueMessage}</div>}
      </>
    );
  };

  return (
    <Tooltip tooltipContent={getHoverTooltip()}>
      <div
        key={`${globalCoordinate.row}-${globalCoordinate.column}`}
        className={`grid-item ${isHighlighted ? 'highlighted' : ''} ${exitIssueMessage ? 'exit-invalid' : ''}`}
        title={exitIssueMessage}
        onMouseDown={onMouseDown}
        onMouseEnter={onMouseEnter}
        onContextMenu={handleContextMenu}
        style={{ backgroundColor: getColor(cellType) }}
      >
        
          {objects.map((objectData) => (
            <GridObject key={objectData.type} objectData={objectData} />
          ))}
          {objects.length > 0 && createPortal(
            <CellContextMenu
              menuId={menuId}
              objects={objects}
              hideAll={hideAll}
              doorsAndWires={doorsAndWires}
              sourceGlobalCoordinate={globalCoordinate}
            />,
            document.body,
          )}
      </div>
    </Tooltip>
  );
}