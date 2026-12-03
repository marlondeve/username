import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrthographicCamera, QuadraticBezierLine, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import {
  ActorId,
  AppLanguage,
  BOARD_SIZE,
  BoardTile,
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  DisplayCameraMode,
  PublicSessionView,
  TokenShape,
  formatMC,
  getBoardLayoutMetrics,
} from '@meritum/protocol';
import { useI18n } from '../i18n.js';
import { Board2D } from './Board2D.js';
import {
  deriveProductTileVisualState,
  getLoadedCenterEmblem,
  getLoadedLogo,
  renderCenterStageCanvas,
  renderCornerTileCanvas,
  renderProductTileCanvas,
  renderTokenMedallionCanvas,
  subscribeLogosLoaded,
} from './tileTextures.js';

// Locked 65-degree elevation orthographic framing
const CAMERA_ELEVATION_DEG = 65;
const CAMERA_ELEVATION_RAD = (CAMERA_ELEVATION_DEG * Math.PI) / 180;
const CAMERA_DISTANCE = 44;

export interface Board3DMetrics {
  tileCount: number;
  sideSteps: number;
  tileStep: number;
  tileSize: number;
  boardHalf: number;
  boardOuterSize: number;
  centerDeckSize: number;
  tokenOffsetScale: number;
  tokenScale: number;
  cornerIconScale: number;
  serverScale: number;
  isCompactGrid: boolean;
}

/**
 * Centralized dynamic 3D board metrics derived strictly from tileCount (28 legacy or 52 official).
 * Preserves exact 1:1 square closed perimeter and generous central arena on every board version.
 */
export function getBoard3DMetrics(tileCount: number = BOARD_SIZE): Board3DMetrics {
  const { sideSteps } = getBoardLayoutMetrics(tileCount);
  if (sideSteps === 7) {
    // Legacy v1_28 (8x8 perimeter)
    const tileStep = 2.68;
    const tileSize = 2.46;
    const boardHalf = 3.5 * tileStep; // 9.38
    return {
      tileCount: 28,
      sideSteps: 7,
      tileStep,
      tileSize,
      boardHalf,
      boardOuterSize: 22.7,
      centerDeckSize: 15.45,
      tokenOffsetScale: 1,
      tokenScale: 1,
      cornerIconScale: 1,
      serverScale: 1,
      isCompactGrid: false,
    };
  }

  // Official v2_52 (14x14 perimeter, sideSteps = 13) and any future 4*N board
  const tileStep = Number((21.06 / sideSteps).toFixed(4)); // 1.62 for 52 tiles
  const tileSize = Number((tileStep * 0.926).toFixed(4)); // 1.50 for 52 tiles (0.12 uniform gap)
  const boardHalf = (sideSteps / 2) * tileStep; // 10.53 for 52 tiles
  const boardOuterSize = Number((boardHalf * 2 + tileSize + 0.96).toFixed(2)); // 23.52
  const centerDeckSize = Number((boardHalf * 2 - tileSize - 0.42).toFixed(2)); // 19.14
  const ratio = tileSize / 2.46;
  return {
    tileCount: sideSteps * 4,
    sideSteps,
    tileStep,
    tileSize,
    boardHalf,
    boardOuterSize,
    centerDeckSize,
    tokenOffsetScale: ratio,
    tokenScale: Math.max(0.68, Math.min(1, ratio * 1.15)),
    cornerIconScale: Math.max(0.64, Math.min(1, ratio * 1.08)),
    serverScale: Math.max(0.66, Math.min(1, ratio * 1.1)),
    isCompactGrid: sideSteps > 7,
  };
}

/**
 * Builds a clean horizontal rounded-square 3D slab (ExtrudeGeometry rotated onto XZ plane)
 * whose top face sits exactly at y = 0 and extends downward by `thickness`, with zero self-intersection.
 */
function createRoundedSlabGeometry(
  size: number,
  thickness: number,
  cornerRadius: number,
  bevelSize = 0.03
): THREE.BufferGeometry {
  const half = size / 2 - bevelSize;
  const r = Math.min(cornerRadius, half * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const depth = Math.max(0.02, thickness - bevelSize * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8,
  });

  // Rotate from XY extrusion (+Z) into horizontal XZ slab where bottom is y=0 and top is y=thickness
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, bevelSize, 0);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a sleek glowing hollow rounded-square perimeter frame (in XZ plane) for the outer electric-blue rim.
 */
function createRoundedFrameGeometry(
  outerSize: number,
  strokeWidth: number,
  height: number,
  cornerRadius: number
): THREE.BufferGeometry {
  const makePath = (half: number, rad: number) => {
    const r = Math.min(rad, half * 0.45);
    const p = new THREE.Path();
    p.moveTo(-half + r, -half);
    p.lineTo(half - r, -half);
    p.quadraticCurveTo(half, -half, half, -half + r);
    p.lineTo(half, half - r);
    p.quadraticCurveTo(half, half, half - r, half);
    p.lineTo(-half + r, half);
    p.quadraticCurveTo(-half, half, -half, half - r);
    p.lineTo(-half, -half + r);
    p.quadraticCurveTo(-half, -half, -half + r, -half);
    return p;
  };

  const outerHalf = outerSize / 2;
  const innerHalf = outerHalf - strokeWidth;
  const shape = new THREE.Shape(makePath(outerHalf, cornerRadius).getPoints(24));
  shape.holes.push(makePath(innerHalf, Math.max(0.1, cornerRadius - strokeWidth)));

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

interface Board3DGeometrySet {
  platformBase: THREE.BufferGeometry;
  platformRim: THREE.BufferGeometry;
  centerDeck: THREE.BufferGeometry;
  centerPlane: THREE.PlaneGeometry;
  tileSlabInactive: THREE.BufferGeometry;
  tileSlabActive: THREE.BufferGeometry;
  tileSlabMid: THREE.BufferGeometry;
  tileGlowFrame: THREE.BufferGeometry;
  tileFace: THREE.PlaneGeometry;
}

const GEOMETRY_SET_CACHE = new Map<number, Board3DGeometrySet>();

function getBoardGeometrySet(tileCount: number): Board3DGeometrySet {
  const m = getBoard3DMetrics(tileCount);
  const cached = GEOMETRY_SET_CACHE.get(m.tileCount);
  if (cached) return cached;

  const tileRadius = m.isCompactGrid ? 0.12 : 0.18;
  const tileBevel = m.isCompactGrid ? 0.018 : 0.025;
  const faceInset = m.isCompactGrid ? 0.05 : 0.1;

  const set: Board3DGeometrySet = {
    platformBase: createRoundedSlabGeometry(m.boardOuterSize, 0.58, 0.82, 0.05),
    platformRim: createRoundedFrameGeometry(m.boardOuterSize + 0.14, 0.14, 0.08, 0.88),
    centerDeck: createRoundedSlabGeometry(m.centerDeckSize, 0.14, 0.48, 0.02),
    centerPlane: new THREE.PlaneGeometry(m.centerDeckSize - 0.25, m.centerDeckSize - 0.25),
    tileSlabInactive: createRoundedSlabGeometry(m.tileSize, 0.22, tileRadius, tileBevel),
    tileSlabActive: createRoundedSlabGeometry(m.tileSize, 0.31, tileRadius, tileBevel),
    tileSlabMid: createRoundedSlabGeometry(m.tileSize, 0.26, tileRadius, tileBevel),
    tileGlowFrame: createRoundedFrameGeometry(
      m.tileSize + (m.isCompactGrid ? 0.075 : 0.11),
      m.isCompactGrid ? 0.052 : 0.075,
      0.055,
      tileRadius + 0.03
    ),
    tileFace: new THREE.PlaneGeometry(m.tileSize - faceInset, m.tileSize - faceInset),
  };
  GEOMETRY_SET_CACHE.set(m.tileCount, set);
  return set;
}

const SHARED_SERVER_LED_GEOM = new THREE.BoxGeometry(0.16, 0.04, 0.015);
const SHARED_PEDESTAL_GEOM = new THREE.CylinderGeometry(0.22, 0.27, 0.14, 24);
const SHARED_RING_GEOM = new THREE.CylinderGeometry(0.25, 0.25, 0.045, 24);
const SHARED_MEDALLION_BODY_GEOM = new THREE.CylinderGeometry(0.32, 0.32, 0.065, 28);
const SHARED_MEDALLION_FACE_GEOM = new THREE.CircleGeometry(0.31, 28);
const SHARED_FOCUS_RING_GEOM = new THREE.RingGeometry(0.38, 0.52, 36);
const SHARED_FOCUS_BEACON_GEOM = new THREE.CylinderGeometry(0.34, 0.42, 1.3, 24, 1, true);
const SHARED_CORNER_ICON_OCTA = new THREE.OctahedronGeometry(0.27, 0);
const SHARED_CORNER_ICON_DODECA = new THREE.DodecahedronGeometry(0.26, 0);
const SHARED_CORNER_ICON_CYL = new THREE.CylinderGeometry(0.19, 0.26, 0.38, 6);
const SHARED_CORNER_ICON_CONE = new THREE.ConeGeometry(0.25, 0.45, 4);

/**
 * Converts a board tile index (0..tileCount-1) into 3D world coordinates [x, y, z]
 * around a 1:1 square closed perimeter with uniform spacing (supports 52-tile and legacy 28-tile boards).
 * Counter-clockwise starting at bottom-left corner (#0 START):
 * - Bottom (0..s): [-boardHalf .. +boardHalf, 0, +boardHalf]
 * - Right (s+1..2s): [+boardHalf, 0, +boardHalf .. -boardHalf]
 * - Top (2s+1..3s): [+boardHalf .. -boardHalf, 0, -boardHalf]
 * - Left (3s+1..4s-1): [-boardHalf, 0, -boardHalf .. +boardHalf]
 */
export function getTileWorldPos(
  index: number,
  tileCount: number = BOARD_SIZE
): [number, number, number] {
  const { sideSteps: s, tileStep, boardHalf } = getBoard3DMetrics(tileCount);
  if (index >= 0 && index <= s) {
    return [-boardHalf + index * tileStep, 0, boardHalf];
  }
  if (index > s && index <= s * 2) {
    return [boardHalf, 0, boardHalf - (index - s) * tileStep];
  }
  if (index > s * 2 && index <= s * 3) {
    return [boardHalf - (index - s * 2) * tileStep, 0, -boardHalf];
  }
  return [-boardHalf, 0, -boardHalf + (index - s * 3) * tileStep];
}

export interface DynamicTokenPlacement {
  dx: number;
  dy: number;
  dz: number;
  scale: number;
  slotIndex: number;
  groupSize: number;
}

/**
 * Dynamic anti-crowding token placement & amphitheater stadium stepping per tile.
 * Adapts cleanly from 1 solo token (prominent centered medallion) up to 12 grouped tokens
 * (4x3 tiered stadium formation where back rows stand taller than front rows so zero logos overlap!).
 */
export function getDynamicTokenPlacement(
  companyId: CompanyId,
  occupants: readonly CompanyId[],
  tileCount: number = BOARD_SIZE
): DynamicTokenPlacement {
  const { tileSize } = getBoard3DMetrics(tileCount);
  const ordered = occupants.length > 0 ? occupants : [companyId];
  const groupSize = ordered.length;
  const idx = Math.max(0, ordered.indexOf(companyId));

  if (groupSize === 1) {
    return {
      dx: 0,
      dy: 0.08,
      dz: tileSize * 0.08,
      scale: 1.16,
      slotIndex: 0,
      groupSize: 1,
    };
  }

  if (groupSize === 2) {
    const col = idx === 0 ? -1 : 1;
    return {
      dx: col * tileSize * 0.27,
      dy: 0.06,
      dz: tileSize * 0.08,
      scale: 0.96,
      slotIndex: idx,
      groupSize: 2,
    };
  }

  if (groupSize <= 4) {
    const row = Math.floor(idx / 2); // 0 = back, 1 = front
    const col = idx % 2 === 0 ? -1 : 1;
    return {
      dx: col * tileSize * 0.27,
      dy: row === 0 ? 0.24 : 0.04,
      dz: (row === 0 ? -0.22 : 0.24) * tileSize,
      scale: 0.86,
      slotIndex: idx,
      groupSize,
    };
  }

  if (groupSize <= 6) {
    const row = Math.floor(idx / 3); // 0 = back, 1 = front
    const col = (idx % 3) - 1; // -1, 0, +1
    return {
      dx: col * tileSize * 0.34,
      dy: row === 0 ? 0.26 : 0.04,
      dz: (row === 0 ? -0.22 : 0.24) * tileSize,
      scale: 0.76,
      slotIndex: idx,
      groupSize,
    };
  }

  if (groupSize <= 9) {
    const row = Math.floor(idx / 3); // 0 = back, 1 = mid, 2 = front
    const col = (idx % 3) - 1;
    const zLevels = [-0.34, 0, 0.34];
    const yLevels = [0.36, 0.18, 0.02];
    return {
      dx: col * tileSize * 0.34,
      dy: yLevels[row] ?? 0.02,
      dz: (zLevels[row] ?? 0) * tileSize,
      scale: 0.68,
      slotIndex: idx,
      groupSize,
    };
  }

  // 10..12 grouped tokens (e.g. all 12 on START #0): 4x3 amphitheater stadium formation
  const row = Math.floor(idx / 4); // 0 = back, 1 = mid, 2 = front
  const col = idx % 4; // 0..3
  const xCols = [-0.45, -0.15, 0.15, 0.45];
  const zLevels = [-0.36, 0, 0.36];
  const yLevels = [0.42, 0.22, 0.02];
  return {
    dx: (xCols[col] ?? 0) * tileSize,
    dy: yLevels[row] ?? 0.02,
    dz: (zLevels[row] ?? 0) * tileSize,
    scale: 0.62,
    slotIndex: idx,
    groupSize,
  };
}

function getOccupantsByTile(view: PublicSessionView): Map<number, CompanyId[]> {
  const map = new Map<number, CompanyId[]>();
  for (const cid of COMPANY_IDS) {
    const pos = view.teams[cid]?.position ?? 0;
    const list = map.get(pos);
    if (list) list.push(cid);
    else map.set(pos, [cid]);
  }
  return map;
}

// Outer perimeter side anchor for physical miniature server racks neatly aligned without covering logos (supports up to 4 racks)
function getServerRackAnchor(
  index: number,
  rackIdx: number,
  totalRacks: number,
  tileCount: number
): [number, number] {
  const { sideSteps: s, tileSize } = getBoard3DMetrics(tileCount);
  const spread = totalRacks >= 4 ? tileSize * 0.125 : tileSize * 0.15;
  const tangent = (rackIdx - (totalRacks - 1) / 2) * spread;
  const edge = tileSize * 0.47;
  if (index >= 1 && index < s) return [tangent, edge];
  if (index > s && index < s * 2) return [edge, tangent];
  if (index > s * 2 && index < s * 3) return [tangent, -edge];
  if (index > s * 3 && index < s * 4) return [-edge, tangent];
  return [0, 0];
}

interface WebGLErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

class WebGLErrorBoundary extends Component<
  WebGLErrorBoundaryProps,
  { hasError: boolean }
> {
  constructor(props: WebGLErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * Locked 65-degree elevation, 0-degree azimuth Orthographic Director Camera.
 * Smoothly glides between:
 * - OVERVIEW: centered full-table view showing all 52 (or 28) tiles with uniform safety margins
 * - FOLLOW_COMPANY: zoomed close-up centered dynamically on the Admin-selected company's token
 */
const AdaptiveOrthographicCamera: React.FC<{
  boardOuterSize: number;
  tileCount: number;
  cameraMode: DisplayCameraMode;
  focusCompanyId: CompanyId | null;
  view: PublicSessionView;
  occupantsByTile: Map<number, CompanyId[]>;
}> = ({ boardOuterSize, tileCount, cameraMode, focusCompanyId, view, occupantsByTile }) => {
  const camRef = useRef<THREE.OrthographicCamera>(null);
  const { size } = useThree();

  const camOffset = useMemo<[number, number, number]>(() => {
    const y = CAMERA_DISTANCE * Math.sin(CAMERA_ELEVATION_RAD);
    const z = CAMERA_DISTANCE * Math.cos(CAMERA_ELEVATION_RAD);
    return [0, y, z];
  }, []);

  const currentLookAtRef = useRef(new THREE.Vector3(0, -0.05, 0));
  const desiredLookAtRef = useRef(new THREE.Vector3(0, -0.05, 0));
  const currentZoomRef = useRef<number | null>(null);
  const desiredZoomRef = useRef<number>(28);

  useEffect(() => {
    const margin = 1.045;
    const projectedW = (boardOuterSize + 0.5) * margin;
    const projectedH =
      ((boardOuterSize + 0.5) * Math.sin(CAMERA_ELEVATION_RAD) +
        1.15 * Math.cos(CAMERA_ELEVATION_RAD)) *
      margin;

    const overviewZoom = Math.max(8, Math.min(size.width / projectedW, size.height / projectedH));

    if (cameraMode === 'FOLLOW_COMPANY' && focusCompanyId && view.teams[focusCompanyId]) {
      const posIdx = view.teams[focusCompanyId].position;
      const [tx, , tz] = getTileWorldPos(posIdx, tileCount);
      const occ = occupantsByTile.get(posIdx) ?? [focusCompanyId];
      const placement = getDynamicTokenPlacement(focusCompanyId, occ, tileCount);
      desiredLookAtRef.current.set(tx + placement.dx * 0.45, 0.25, tz + placement.dz * 0.45);
      desiredZoomRef.current = overviewZoom * (tileCount > 28 ? 3.25 : 2.45);
    } else {
      desiredLookAtRef.current.set(0, -0.05, 0);
      desiredZoomRef.current = overviewZoom;
    }

    if (currentZoomRef.current === null && camRef.current) {
      currentZoomRef.current = desiredZoomRef.current;
      currentLookAtRef.current.copy(desiredLookAtRef.current);
      camRef.current.position.set(
        currentLookAtRef.current.x + camOffset[0],
        currentLookAtRef.current.y + camOffset[1],
        currentLookAtRef.current.z + camOffset[2]
      );
      camRef.current.lookAt(currentLookAtRef.current);
      camRef.current.zoom = currentZoomRef.current;
      camRef.current.updateProjectionMatrix();
    }
  }, [size.width, size.height, boardOuterSize, tileCount, cameraMode, focusCompanyId, view.teams, occupantsByTile, camOffset]);

  useFrame((_state, delta) => {
    const cam = camRef.current;
    if (!cam) return;
    const posDistSq = currentLookAtRef.current.distanceToSquared(desiredLookAtRef.current);
    const prevZoom = currentZoomRef.current ?? desiredZoomRef.current;
    const zoomDiff = Math.abs(desiredZoomRef.current - prevZoom);
    if (posDistSq < 1e-6 && zoomDiff < 0.005) {
      return;
    }

    const alpha = view.display.reduceMotion ? 1 : 1 - Math.exp(-Math.min(delta, 0.08) * 6.5);
    if (posDistSq >= 1e-6) {
      currentLookAtRef.current.lerp(desiredLookAtRef.current, alpha);
      cam.position.set(
        currentLookAtRef.current.x + camOffset[0],
        currentLookAtRef.current.y + camOffset[1],
        currentLookAtRef.current.z + camOffset[2]
      );
      cam.lookAt(currentLookAtRef.current);
    }

    if (zoomDiff >= 0.005) {
      const nextZoom = prevZoom + (desiredZoomRef.current - prevZoom) * alpha;
      currentZoomRef.current = nextZoom;
      cam.zoom = nextZoom;
      cam.updateProjectionMatrix();
    }
  });

  return (
    <OrthographicCamera
      ref={camRef}
      makeDefault
      position={camOffset}
      near={0.5}
      far={180}
    />
  );
};

/**
 * Miniature physical 3D Server Rack visually distinguishing active vs pending (next-round) upgrades
 */
const ServerRack3D: React.FC<{
  position: [number, number, number];
  color: string;
  scale?: number;
  isPending?: boolean;
}> = ({ position, color, scale = 1, isPending }) => {
  return (
    <group position={position} scale={scale}>
      <RoundedBox args={[0.24, 0.44, 0.24]} radius={0.03} smoothness={2} castShadow>
        <meshStandardMaterial
          color={isPending ? '#0c4a6e' : '#0f172a'}
          metalness={isPending ? 0.35 : 0.85}
          roughness={0.22}
          transparent={Boolean(isPending)}
          opacity={isPending ? 0.68 : 1}
        />
      </RoundedBox>
      {[-0.11, 0, 0.11].map((yOff, i) => (
        <mesh key={i} geometry={SHARED_SERVER_LED_GEOM} position={[0, yOff, 0.125]}>
          <meshStandardMaterial
            color={isPending ? '#38bdf8' : color}
            emissive={isPending ? '#38bdf8' : color}
            emissiveIntensity={isPending ? 1.8 : 1.5}
          />
        </mesh>
      ))}
    </group>
  );
};

/**
 * Redesigned 3D Tile Component:
 * - Integrated high-resolution 512x512 CanvasTexture directly on the rounded 3D tile slab
 * - Zero external floating HTML labels
 * - Dynamically adapts geometry to 52-tile (v2_52) and legacy 28-tile (v1_28) boards
 * - Distinct inactive / active / multi-shareholder (4x25%) / pending-next-round visual states
 */
const BoardTile3D: React.FC<{
  tile: BoardTile;
  view: PublicSessionView;
  logoVersion: number;
  lang: AppLanguage;
}> = React.memo(({ tile, view, logoVersion, lang }) => {
  const tileCount = view.tiles.length;
  const metrics = getBoard3DMetrics(tileCount);
  const geomSet = getBoardGeometrySet(tileCount);
  const [wx, wy, wz] = getTileWorldPos(tile.index, tileCount);
  const prod = view.products[tile.index];
  const snapProd = view.currentRound?.snapshot.products[tile.index];
  const company = tile.companyId ? COMPANIES[tile.companyId] : null;
  const isCorner = tile.type !== 'PRODUCT';

  const productVisualState = useMemo(
    () =>
      deriveProductTileVisualState(
        tile,
        prod,
        snapProd,
        view.currentRoundId,
        view.rules.maxServersPerProduct,
        view.tiles
      ),
    [tile, prod, snapProd, view.currentRoundId, view.rules.maxServersPerProduct, view.tiles]
  );

  const isActiveNow = Boolean(productVisualState?.isActiveNow);
  const isPendingActivation = Boolean(productVisualState?.isPendingActivation);
  const tileHeight = isActiveNow ? 0.31 : isPendingActivation || isCorner ? 0.26 : 0.22;
  const slabGeometry = isActiveNow
    ? geomSet.tileSlabActive
    : isPendingActivation || isCorner
      ? geomSet.tileSlabMid
      : geomSet.tileSlabInactive;

  // Persistent per-tile 512x512 CanvasTexture (4x lower VRAM than 1024px while staying >2x sharp even on live zoom)
  const gl = useThree((s) => s.gl);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    canvasRef.current = canvas;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    return tex;
  }, [gl]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  // Redraw texture STRICTLY when this tile's authoritative stateKey actually changes!
  const stateKey = useMemo(() => {
    if (isCorner) {
      return `corner:${lang}:${tile.index}:${tile.type}:${view.rules.lapBonusCents}:${view.rules.fiscalAuditPenaltyCents}:${view.rules.capitalMarketDiscountCents}:${view.rules.enableInnovationDeck}`;
    }
    if (!productVisualState) return `empty:${lang}:${tile.index}`;
    const blkSig = productVisualState.blocks
      .map((b) => `${b.ownerCompanyId}${b.pendingNextRound ? '*' : ''}`)
      .join(',');
    return `prod:${lang}:${productVisualState.name}:${productVisualState.priceCents}:${productVisualState.effectiveRentCents}:${productVisualState.nextRoundRentCents}:${productVisualState.isActiveNow}:${productVisualState.isPendingActivation}:${productVisualState.serversActive}:${productVisualState.serversPending}:${blkSig}:lv${logoVersion}`;
  }, [
    isCorner,
    lang,
    tile.type,
    tile.index,
    view.rules.lapBonusCents,
    view.rules.fiscalAuditPenaltyCents,
    view.rules.capitalMarketDiscountCents,
    view.rules.enableInnovationDeck,
    productVisualState,
    logoVersion,
  ]);

  const drawArgsRef = useRef({
    isCorner,
    tileIndex: tile.index,
    tileType: tile.type,
    rules: view.rules,
    productVisualState,
    lang,
  });
  drawArgsRef.current = {
    isCorner,
    tileIndex: tile.index,
    tileType: tile.type,
    rules: view.rules,
    productVisualState,
    lang,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const args = drawArgsRef.current;
    if (args.isCorner && args.tileType !== 'PRODUCT') {
      renderCornerTileCanvas(canvas, args.tileType, args.rules, args.tileIndex, args.lang);
    } else if (args.productVisualState) {
      const logo = getLoadedLogo(args.productVisualState.companyId);
      renderProductTileCanvas(canvas, args.productVisualState, logo, args.lang);
    }
    texture.needsUpdate = true;
  }, [stateKey, texture]);

  const totalServerRacks =
    productVisualState && (isActiveNow || isPendingActivation)
      ? productVisualState.serversActive + productVisualState.serversPending
      : 0;

  return (
    <group position={[wx, wy, wz]}>
      {/* 3D Rounded-XZ Tile Slab with Real Thickness & Relief */}
      <mesh geometry={slabGeometry} receiveShadow castShadow>
        <meshStandardMaterial
          color={
            isCorner
              ? '#0b1930'
              : isActiveNow
                ? '#f0f7ff'
                : '#dde6f2'
          }
          metalness={isCorner ? 0.55 : 0.1}
          roughness={isCorner ? 0.35 : 0.42}
        />
      </mesh>

      {/* Subtle Illuminated Base Rim around Active / Pending / Corner Tiles */}
      {(isActiveNow || isPendingActivation || isCorner) && (
        <mesh geometry={geomSet.tileGlowFrame} position={[0, 0.015, 0]}>
          <meshStandardMaterial
            color={
              isPendingActivation
                ? '#38bdf8'
                : company
                  ? company.color
                  : tile.type === 'FISCAL_AUDIT'
                    ? '#ef4444'
                    : tile.type === 'INNOVATION_RISK'
                      ? '#a855f7'
                      : '#38bdf8'
            }
            emissive={
              isPendingActivation
                ? '#0ea5e9'
                : company
                  ? company.color
                  : tile.type === 'FISCAL_AUDIT'
                    ? '#dc2626'
                    : tile.type === 'INNOVATION_RISK'
                      ? '#9333ea'
                      : '#0ea5e9'
            }
            emissiveIntensity={isActiveNow ? 1.25 : 0.9}
          />
        </mesh>
      )}

      {/* Flush Ultra-Crisp 1024x1024 Printed Surface Texture (glare-free, zero tone-mapping wash) */}
      <mesh
        geometry={geomSet.tileFace}
        position={[0, tileHeight + 0.008, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>

      {/* Small Tactile 3D Icon on Special Corners (Anchored cleanly in the upper icon halo) */}
      {isCorner && (
        <group
          position={[0, tileHeight + 0.2 * metrics.cornerIconScale, -0.32 * metrics.cornerIconScale]}
          scale={metrics.cornerIconScale}
        >
          {tile.type === 'START' && (
            <mesh geometry={SHARED_CORNER_ICON_OCTA} castShadow>
              <meshStandardMaterial
                color="#38bdf8"
                emissive="#0ea5e9"
                emissiveIntensity={0.9}
                metalness={0.75}
                roughness={0.2}
              />
            </mesh>
          )}
          {tile.type === 'INNOVATION_RISK' && (
            <mesh geometry={SHARED_CORNER_ICON_DODECA} castShadow>
              <meshStandardMaterial
                color="#c084fc"
                emissive="#9333ea"
                emissiveIntensity={0.9}
                metalness={0.65}
                roughness={0.22}
              />
            </mesh>
          )}
          {tile.type === 'CAPITAL_MARKET' && (
            <mesh geometry={SHARED_CORNER_ICON_CYL} castShadow>
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#d97706"
                emissiveIntensity={0.95}
                metalness={0.82}
                roughness={0.18}
              />
            </mesh>
          )}
          {tile.type === 'FISCAL_AUDIT' && (
            <mesh geometry={SHARED_CORNER_ICON_CONE} castShadow>
              <meshStandardMaterial
                color="#f87171"
                emissive="#dc2626"
                emissiveIntensity={0.95}
                metalness={0.6}
                roughness={0.22}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Physical Miniature 3D Server Racks Anchored Cleanly on Outer Tile Edge */}
      {productVisualState &&
        totalServerRacks > 0 &&
        Array.from({ length: totalServerRacks }).map((_, sIdx) => {
          const isPending = sIdx >= productVisualState.serversActive;
          const [rx, rz] = getServerRackAnchor(tile.index, sIdx, totalServerRacks, tileCount);
          return (
            <ServerRack3D
              key={sIdx}
              position={[rx, tileHeight + 0.11 * metrics.serverScale, rz]}
              color={company?.color ?? '#38bdf8'}
              scale={metrics.serverScale}
              isPending={isPending}
            />
          );
        })}
    </group>
  );
});

const TokenGeometry3D: React.FC<{ shape: TokenShape; color: string }> = ({ shape, color }) => {
  const matProps = {
    color,
    emissive: color,
    emissiveIntensity: 0.45,
    metalness: 0.65,
    roughness: 0.2,
  };

  switch (shape) {
    case 'HEX':
      return (
        <mesh position={[0, 0.13, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 0.34, 6]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'OCTA':
      return (
        <mesh position={[0, 0.15, 0]} castShadow>
          <octahedronGeometry args={[0.19, 0]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'CONE':
      return (
        <mesh position={[0, 0.15, 0]} castShadow>
          <coneGeometry args={[0.17, 0.38, 4]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'ROCKET':
      return (
        <mesh position={[0, 0.16, 0]} castShadow>
          <coneGeometry args={[0.14, 0.42, 8]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'PRISM':
      return (
        <mesh position={[0, 0.14, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.17, 0.34, 3]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'SHIELD':
      return (
        <mesh position={[0, 0.14, 0]} castShadow>
          <boxGeometry args={[0.22, 0.32, 0.14]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'HELIX':
      return (
        <mesh position={[0, 0.15, 0]} castShadow>
          <torusGeometry args={[0.13, 0.06, 12, 24]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'DODECA':
      return (
        <mesh position={[0, 0.14, 0]} castShadow>
          <dodecahedronGeometry args={[0.17, 0]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'TALON':
      return (
        <mesh position={[0, 0.15, 0]} castShadow>
          <tetrahedronGeometry args={[0.2, 0]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'CRYSTAL':
      return (
        <mesh position={[0, 0.14, 0]} castShadow>
          <icosahedronGeometry args={[0.17, 0]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'TURBINE':
      return (
        <mesh position={[0, 0.13, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.19, 0.34, 8]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
    case 'MONOLITH':
    default:
      return (
        <mesh position={[0, 0.15, 0]} castShadow>
          <boxGeometry args={[0.19, 0.38, 0.19]} />
          <meshStandardMaterial {...matProps} />
        </mesh>
      );
  }
};

/**
 * 3D Corporate Token with smooth tile-by-tile path interpolation along board perimeter
 */
/**
 * Redesigned 3D Corporate Token with:
 * - Dynamic anti-crowding slot packing + stadium stepping (zero overlap from 1 up to 12 grouped tokens)
 * - Pure 3D high-resolution circular logo medallion tilted toward the 65° camera (zero floating DOM pill clutter)
 * - Animated gold/corporate spotlight halo & elevation boost when focused by Admin Director Camera zoom
 */
const CorporateToken3D: React.FC<{
  companyId: CompanyId;
  view: PublicSessionView;
  occupantsByTile: Map<number, CompanyId[]>;
  logoVersion: number;
  isFocused: boolean;
}> = React.memo(({ companyId, view, occupantsByTile, logoVersion, isFocused }) => {
  const groupRef = useRef<THREE.Group>(null);
  const spireRef = useRef<THREE.Group>(null);
  const focusRingRef = useRef<THREE.Mesh>(null);
  const tileCount = view.tiles.length;
  const metrics = getBoard3DMetrics(tileCount);
  const company = COMPANIES[companyId];
  const currentPosIndex = view.teams[companyId]?.position ?? 0;
  const roll = view.currentRound?.revealedRolls?.[companyId] ?? null;

  const occupantsHere = occupantsByTile.get(currentPosIndex) ?? [companyId];
  const placement = getDynamicTokenPlacement(companyId, occupantsHere, tileCount);
  const baseTileTopY = metrics.isCompactGrid ? 0.42 : 0.52;
  const finalY = baseTileTopY + placement.dy + (isFocused ? 0.14 : 0);
  const effectiveScale = metrics.tokenScale * placement.scale * (isFocused ? 1.15 : 1);

  const waypointsRef = useRef<THREE.Vector3[]>([]);
  const progressRef = useRef<number>(1);
  const lastAnimatedRollIdRef = useRef<string | null>(null);

  // Per-token circular medallion CanvasTexture (256x256, crisp & lightweight on GPU)
  const gl = useThree((s) => s.gl);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const medallionTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    canvasRef.current = canvas;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    return tex;
  }, [gl]);

  useEffect(() => {
    return () => {
      medallionTex.dispose();
    };
  }, [medallionTex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const logo = getLoadedLogo(companyId);
    renderTokenMedallionCanvas(canvas, companyId, logo, isFocused);
    medallionTex.needsUpdate = true;
  }, [companyId, logoVersion, isFocused, medallionTex]);

  useEffect(() => {
    if (
      roll &&
      roll.id !== lastAnimatedRollIdRef.current &&
      roll.trajectory.length > 0 &&
      !view.display.reduceMotion
    ) {
      lastAnimatedRollIdRef.current = roll.id;
      const pts: THREE.Vector3[] = [roll.fromPosition, ...roll.trajectory].map(
        (tIdx, idx, arr) => {
          const [tx, , tz] = getTileWorldPos(tIdx, tileCount);
          const isFinal = idx === arr.length - 1;
          return new THREE.Vector3(
            tx + (isFinal ? placement.dx : 0),
            isFinal ? finalY : baseTileTopY + 0.12,
            tz + (isFinal ? placement.dz : 0)
          );
        }
      );
      waypointsRef.current = pts;
      progressRef.current = 0;
    } else {
      const [tx, , tz] = getTileWorldPos(currentPosIndex, tileCount);
      waypointsRef.current = [new THREE.Vector3(tx + placement.dx, finalY, tz + placement.dz)];
      progressRef.current = 1;
    }
  }, [roll, currentPosIndex, placement.dx, placement.dz, finalY, baseTileTopY, tileCount, view.display.reduceMotion]);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const pts = waypointsRef.current;
    if (pts.length <= 1 || progressRef.current >= 1) {
      const target = pts[pts.length - 1];
      if (target) {
        groupRef.current.position.lerp(target, 0.22);
      }
      if (spireRef.current) {
        spireRef.current.rotation.y += delta * (isFocused ? 1.8 : 0.9);
      }
    } else {
      const speed = 1.6 / Math.max(1, pts.length - 1);
      progressRef.current = Math.min(1, progressRef.current + delta * speed * 2.5);
      const totalSegments = pts.length - 1;
      const scaled = progressRef.current * totalSegments;
      const segIdx = Math.min(totalSegments - 1, Math.floor(scaled));
      const segT = scaled - segIdx;

      const p0 = pts[segIdx];
      const p1 = pts[segIdx + 1];
      groupRef.current.position.lerpVectors(p0, p1, segT);
      groupRef.current.position.y = Math.max(p0.y, p1.y) + Math.sin(segT * Math.PI) * 0.36;
      if (spireRef.current) {
        spireRef.current.rotation.y += delta * 2.8;
      }
    }

    if (focusRingRef.current && isFocused) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 4.5) * 0.12;
      focusRingRef.current.scale.set(pulse, pulse, 1);
    }
  });

  const [initX, , initZ] = getTileWorldPos(currentPosIndex, tileCount);

  return (
    <group
      ref={groupRef}
      position={[initX + placement.dx, finalY, initZ + placement.dz]}
      scale={effectiveScale}
    >
      {/* Metallic Base Pedestal & Glowing Corporate Energy Ring */}
      <mesh geometry={SHARED_PEDESTAL_GEOM} position={[0, -0.18, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh geometry={SHARED_RING_GEOM} position={[0, -0.11, 0]}>
        <meshStandardMaterial
          color={company.color}
          emissive={company.color}
          emissiveIntensity={isFocused ? 2.1 : 1.4}
        />
      </mesh>

      {/* Rotating 3D Corporate Pawn Spire */}
      <group ref={spireRef}>
        <TokenGeometry3D shape={company.tokenShape} color={company.color} />
      </group>

      {/* Tilted 3D Circular Corporate Logo Medallion (faces 65° camera cleanly with zero HTML overlap!) */}
      <group position={[0, 0.44, 0]} rotation={[0.42, 0, 0]}>
        <mesh geometry={SHARED_MEDALLION_BODY_GEOM} castShadow>
          <meshStandardMaterial
            color={isFocused ? '#facc15' : company.color}
            emissive={isFocused ? '#eab308' : company.color}
            emissiveIntensity={isFocused ? 0.75 : 0.25}
            metalness={0.45}
            roughness={0.28}
          />
        </mesh>
        <mesh
          geometry={SHARED_MEDALLION_FACE_GEOM}
          position={[0, 0.036, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <meshBasicMaterial map={medallionTex} transparent toneMapped={false} />
        </mesh>
      </group>

      {/* Director Camera Spotlight Ring & Soft Vertical Beacon when focused from /admin */}
      {isFocused && (
        <>
          <mesh
            ref={focusRingRef}
            geometry={SHARED_FOCUS_RING_GEOM}
            position={[0, -0.22, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={2.2}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={SHARED_FOCUS_BEACON_GEOM} position={[0, 0.42, 0]}>
            <meshStandardMaterial
              color={company.color}
              emissive={company.color}
              emissiveIntensity={1.4}
              transparent
              opacity={0.16}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </>
      )}
    </group>
  );
});

/**
 * 1:1 Square Dark Technological 3D Board Platform with Visible Thickness,
 * Electric Blue Perimeter Illumination, and Clean Uncluttered Center Arena
 */
const BoardPlatform3D: React.FC<{
  tileCount: number;
  logoVersion: number;
  lang: AppLanguage;
}> = React.memo(({ tileCount, logoVersion, lang }) => {
  const gl = useThree((s) => s.gl);
  const geomSet = getBoardGeometrySet(tileCount);
  const { canvas: centerCanvas, texture: centerTex } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    renderCenterStageCanvas(c, getLoadedCenterEmblem(), lang);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return { canvas: c, texture: t };
  }, [gl]);

  useEffect(() => {
    renderCenterStageCanvas(centerCanvas, getLoadedCenterEmblem(), lang);
    centerTex.needsUpdate = true;
  }, [centerCanvas, centerTex, logoVersion, lang]);

  useEffect(() => {
    return () => {
      centerTex.dispose();
    };
  }, [centerTex]);

  return (
    <group position={[0, 0, 0]}>
      {/* Deep Architectural 1:1 Square Base Platform with Visible 3D Thickness (top sits at y = 0) */}
      <mesh
        geometry={geomSet.platformBase}
        position={[0, -0.58, 0]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color="#081428" metalness={0.55} roughness={0.38} />
      </mesh>

      {/* Soft Medium-Light Blue Outer Perimeter Rim (Rounded 1:1 Frame) */}
      <mesh geometry={geomSet.platformRim} position={[0, -0.05, 0]}>
        <meshStandardMaterial
          color="#2563eb"
          emissive="#3b82f6"
          emissiveIntensity={0.48}
          metalness={0.25}
          roughness={0.38}
        />
      </mesh>

      {/* Clean, Wide Central Arena Panel (Uncluttered & Ready for Center Stage Animations) */}
      <mesh geometry={geomSet.centerDeck} position={[0, -0.02, 0]} receiveShadow>
        <meshStandardMaterial color="#09162b" metalness={0.45} roughness={0.42} />
      </mesh>
      <mesh
        geometry={geomSet.centerPlane}
        position={[0, 0.128, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <meshBasicMaterial map={centerTex} toneMapped={false} />
      </mesh>
    </group>
  );
});

function getActorAnchorWorldPos(
  actorId: ActorId,
  view: PublicSessionView,
  occupantsByTile: Map<number, CompanyId[]>
): [number, number, number] {
  if (actorId === 'BANK' || actorId === 'SYSTEM' || actorId === 'ADMIN' || actorId === 'POLICE') {
    return [0, 0.65, 0];
  }
  const tileCount = view.tiles.length;
  const posIdx = view.teams[actorId]?.position ?? 0;
  const [tx, , tz] = getTileWorldPos(posIdx, tileCount);
  const occ = occupantsByTile.get(posIdx) ?? [actorId];
  const placement = getDynamicTokenPlacement(actorId, occ, tileCount);
  return [tx + placement.dx, 0.65 + placement.dy, tz + placement.dz];
}

function formatTransferActor(actorId: ActorId, lang: AppLanguage): string {
  if (actorId === 'BANK') return lang === 'en' ? 'BANK' : 'BANCA';
  if (actorId === 'POLICE') return lang === 'en' ? 'POLICE' : 'POLICÍA';
  if (actorId === 'SYSTEM') return lang === 'en' ? 'SYSTEM' : 'SISTEMA';
  return actorId;
}

const SettlementTransfers3D: React.FC<{
  view: PublicSessionView;
  occupantsByTile: Map<number, CompanyId[]>;
  lang: AppLanguage;
}> = ({ view, occupantsByTile, lang }) => {
  const transfers = view.currentRound?.settlementTransfers ?? [];
  if (transfers.length === 0 || view.phase !== 'MOVE_SETTLE') {
    return null;
  }

  return (
    <group>
      {transfers.slice(0, 8).map((tr, idx) => {
        const start = getActorAnchorWorldPos(tr.fromId, view, occupantsByTile);
        const end = getActorAnchorWorldPos(tr.toId, view, occupantsByTile);
        const mid: [number, number, number] = [
          (start[0] + end[0]) / 2,
          2.2 + (idx % 3) * 0.45,
          (start[2] + end[2]) / 2,
        ];
        const color =
          tr.kind === 'LAP_BONUS'
            ? '#10b981'
            : tr.kind === 'FISCAL_AUDIT'
              ? '#ef4444'
              : tr.toId !== 'BANK' && (COMPANY_IDS as readonly string[]).includes(tr.toId)
                ? COMPANIES[tr.toId as CompanyId].color
                : '#38bdf8';

        return (
          <group key={idx}>
            <QuadraticBezierLine
              start={start}
              end={end}
              mid={mid}
              color={color}
              lineWidth={2.5}
              dashed={false}
            />
            <Html position={mid} center zIndexRange={[20, 0]}>
              <div
                style={{ borderColor: color }}
                className="pointer-events-none select-none whitespace-nowrap rounded-full border bg-slate-950/95 px-2 py-0.5 font-mono-num text-[10px] font-black text-white shadow-lg"
              >
                {formatTransferActor(tr.fromId, lang)} → {formatTransferActor(tr.toId, lang)}:{' '}
                {formatMC(tr.grossAmountCents, true, lang)}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
};

export const Board3DScene: React.FC<{ view: PublicSessionView }> = React.memo(({ view }) => {
  const { lang } = useI18n();
  const [logoVersion, setLogoVersion] = useState(0);

  useEffect(() => {
    return subscribeLogosLoaded(() => {
      setLogoVersion((v) => v + 1);
    });
  }, []);

  if (view.display.fallback2D) {
    return (
      <div className="p-4">
        <Board2D view={view} />
      </div>
    );
  }

  // Native-capped DPR so 1080p big screens/projectors stay at silky 60fps without forced 4K supersampling
  const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const dpr: number =
    view.display.quality === 'LOW'
      ? 1
      : view.display.quality === 'MEDIUM'
        ? Math.min(1.25, nativeDpr)
        : Math.min(1.75, nativeDpr);

  const shadowMapSize = view.display.quality === 'HIGH' ? 1024 : 512;
  const tileCount = view.tiles.length;
  const boardMetrics = getBoard3DMetrics(tileCount);
  const occupantsByTile = useMemo(() => getOccupantsByTile(view), [view.teams]);
  const cameraMode = view.display.cameraMode ?? 'OVERVIEW';
  const focusCompanyId =
    cameraMode === 'FOLLOW_COMPANY' ? (view.display.cameraFocusCompanyId ?? null) : null;

  return (
    <WebGLErrorBoundary
      fallback={
        <div className="p-4">
          <Board2D view={view} />
        </div>
      }
    >
      <div
        data-testid="board-3d-canvas-container"
        className="relative h-full w-full min-h-[540px]"
      >
        <Canvas
          shadows={view.display.quality !== 'LOW'}
          dpr={dpr}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
        >
          <color attach="background" args={['#040915']} />

          {/* Locked 65° Elevation Orthographic Director Camera (Overview <-> Smooth Zoom to Company Token) */}
          <AdaptiveOrthographicCamera
            boardOuterSize={boardMetrics.boardOuterSize}
            tileCount={tileCount}
            cameraMode={cameraMode}
            focusCompanyId={focusCompanyId}
            view={view}
            occupantsByTile={occupantsByTile}
          />

          {/* Studio 3D Tabletop Lighting for Clear Relief, Luminous White Tiles & Soft Shadows */}
          <ambientLight intensity={0.75} />
          <hemisphereLight args={['#e0f2fe', '#0b1830', 0.65]} />
          <directionalLight
            position={[-12, 32, 16]}
            intensity={1.15}
            castShadow={view.display.quality !== 'LOW'}
            shadow-mapSize-width={shadowMapSize}
            shadow-mapSize-height={shadowMapSize}
            shadow-camera-left={-15}
            shadow-camera-right={15}
            shadow-camera-top={15}
            shadow-camera-bottom={-15}
            shadow-camera-near={5}
            shadow-camera-far={75}
            shadow-bias={-0.0004}
          />
          <directionalLight position={[14, 18, -12]} intensity={0.45} color="#7dd3fc" />

          <BoardPlatform3D tileCount={tileCount} logoVersion={logoVersion} lang={lang} />

          {view.tiles.map((tile) => (
            <BoardTile3D
              key={tile.index}
              tile={tile}
              view={view}
              logoVersion={logoVersion}
              lang={lang}
            />
          ))}

          {COMPANY_IDS.map((cid) => (
            <CorporateToken3D
              key={cid}
              companyId={cid}
              view={view}
              occupantsByTile={occupantsByTile}
              logoVersion={logoVersion}
              isFocused={focusCompanyId === cid}
            />
          ))}

          <SettlementTransfers3D view={view} occupantsByTile={occupantsByTile} lang={lang} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
});
