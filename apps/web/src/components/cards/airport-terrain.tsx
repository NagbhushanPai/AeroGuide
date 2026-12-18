"use client";

import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as THREE from "three";
import { useEffect, useRef, useState } from "react";

import type { MapAirport } from "@/lib/airports";
import type { LoungeSummary } from "@/lib/api/client";

const TILE_ZOOM = 10;
const TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const GRID = 128;
const TILE_PIXELS = 256;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type Props = { airport: MapAirport | null; lounges: readonly LoungeSummary[] };

function tileFor(lat: number, lon: number) {
  const count = 2 ** TILE_ZOOM;
  const x = ((lon + 180) / 360) * count;
  const radians = (lat * Math.PI) / 180;
  const y = ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * count;
  return {
    x: Math.floor(x),
    y: Math.floor(y),
    px: (x % 1) * TILE_PIXELS,
    py: (y % 1) * TILE_PIXELS,
  };
}

async function elevationPixels(
  airport: MapAirport,
): Promise<{ data: Uint8ClampedArray; offset: number }> {
  const tile = tileFor(airport.lat, airport.lon);
  const stitched = document.createElement("canvas");
  stitched.width = TILE_PIXELS * 3;
  stitched.height = TILE_PIXELS * 3;
  const context = stitched.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable");

  await Promise.all(
    [-1, 0, 1].flatMap((dy) =>
      [-1, 0, 1].map(async (dx) => {
        const count = 2 ** TILE_ZOOM;
        const x = (tile.x + dx + count) % count;
        const y = tile.y + dy;
        if (y < 0 || y >= count) throw new Error("Elevation tile is outside the map");
        const response = await fetch(`${TERRARIUM}/${TILE_ZOOM}/${x}/${y}.png`);
        if (!response.ok) throw new Error("Elevation tile could not be loaded");
        const bitmap = await createImageBitmap(await response.blob());
        context.drawImage(bitmap, (dx + 1) * TILE_PIXELS, (dy + 1) * TILE_PIXELS);
        bitmap.close();
      }),
    ),
  );
  const startX = Math.round(TILE_PIXELS + tile.px - TILE_PIXELS / 2);
  const startY = Math.round(TILE_PIXELS + tile.py - TILE_PIXELS / 2);
  const data = context.getImageData(startX, startY, TILE_PIXELS, TILE_PIXELS).data;
  return { data, offset: TILE_PIXELS / 2 };
}

function altitude(data: Uint8ClampedArray, x: number, y: number) {
  const index =
    (Math.max(0, Math.min(TILE_PIXELS - 1, y)) * TILE_PIXELS +
      Math.max(0, Math.min(TILE_PIXELS - 1, x))) *
    4;
  return data[index] * 256 + data[index + 1] + data[index + 2] / 256 - 32768;
}

export default function AirportTerrain({ airport, lounges }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !airport) return;
    const skipMotion = reducedMotion || window.matchMedia(REDUCED_MOTION).matches;
    let disposed = false;
    let animation = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let geometry: THREE.PlaneGeometry | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#eaf0ef");
    const camera = new THREE.PerspectiveCamera(42, 1, 10, 100_000);
    camera.position.set(0, 15_000, 24_000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x53645e, 2.2));
    const sunlight = new THREE.DirectionalLight(0xffffff, 2.4);
    sunlight.position.set(-15_000, 25_000, 10_000);
    scene.add(sunlight);

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      host.appendChild(renderer.domElement);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 3_000;
      controls.maxDistance = 45_000;
      controls.minPolarAngle = 0.25;
      controls.maxPolarAngle = Math.PI / 2.08;
      controls.target.set(0, 0, 0);
    } catch {
      window.setTimeout(() => setFailed(true), 0);
      return;
    }

    const resize = () => {
      if (!host || !renderer) return;
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    void elevationPixels(airport)
      .then(({ data }) => {
        if (disposed || !renderer) return;
        const metersPerPixel =
          (Math.cos((airport.lat * Math.PI) / 180) * 2 * Math.PI * 6_378_137) /
          (TILE_PIXELS * 2 ** TILE_ZOOM);
        const size = metersPerPixel * TILE_PIXELS;
        geometry = new THREE.PlaneGeometry(size, size, GRID, GRID);
        geometry.rotateX(-Math.PI / 2);
        const positions = geometry.attributes.position as THREE.BufferAttribute;
        const heights: number[] = [];
        for (let index = 0; index < positions.count; index++) {
          const u = (index % (GRID + 1)) / GRID;
          const v = Math.floor(index / (GRID + 1)) / GRID;
          const pixelX = u * (TILE_PIXELS - 1);
          const pixelY = v * (TILE_PIXELS - 1);
          heights.push(altitude(data, pixelX, pixelY));
        }
        const minHeight = Math.min(...heights);
        const maxHeight = Math.max(...heights);
        const colors: number[] = [];
        for (let index = 0; index < positions.count; index++) {
          const height = heights[index] - minHeight;
          positions.setY(index, skipMotion ? height * 1.5 : 0);
          const tint = new THREE.Color().setHSL(
            0.29 -
              (Math.max(0, heights[index] - minHeight) / Math.max(1, maxHeight - minHeight)) * 0.18,
            0.27,
            0.44 + (height / Math.max(1, maxHeight - minHeight)) * 0.19,
          );
          colors.push(tint.r, tint.g, tint.b);
        }
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        positions.needsUpdate = true;
        geometry.computeVertexNormals();
        const terrain = new THREE.Mesh(
          geometry,
          new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
        );
        scene.add(terrain);

        const airportHeight = altitude(data, TILE_PIXELS / 2, TILE_PIXELS / 2) - minHeight;
        const marker = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(size / 90, 180), 20, 16),
          new THREE.MeshStandardMaterial({ color: "#c74335", emissive: "#48120c" }),
        );
        marker.position.set(0, airportHeight * 1.5 + 140, 0);
        scene.add(marker);
        for (const lounge of lounges) {
          if (lounge.lat == null || lounge.lon == null) continue;
          const x =
            (((lounge.lon - airport.lon) * Math.PI) / 180) *
            6_378_137 *
            Math.cos((airport.lat * Math.PI) / 180);
          const z = (((airport.lat - lounge.lat) * Math.PI) / 180) * 6_378_137;
          if (Math.abs(x) > size / 2 || Math.abs(z) > size / 2) continue;
          const px = Math.round(TILE_PIXELS / 2 + x / metersPerPixel);
          const py = Math.round(TILE_PIXELS / 2 + z / metersPerPixel);
          const loungeHeight = altitude(data, px, py) - minHeight;
          const loungeMarker = new THREE.Mesh(
            new THREE.SphereGeometry(Math.max(size / 150, 100), 12, 10),
            new THREE.MeshStandardMaterial({ color: "#e5a52f", emissive: "#4f3510" }),
          );
          loungeMarker.position.set(x, loungeHeight * 1.5 + 100, z);
          scene.add(loungeMarker);
        }

        const start = performance.now();
        const draw = (now: number) => {
          if (disposed || !renderer || !controls) return;
          if (!skipMotion) {
            const progress = Math.min(1, (now - start) / 1_200);
            const eased = 1 - (1 - progress) ** 3;
            for (let index = 0; index < positions.count; index++) {
              positions.setY(
                index,
                heights[index] - minHeight > 0 ? (heights[index] - minHeight) * eased * 1.5 : 0,
              );
            }
            positions.needsUpdate = true;
            geometry?.computeVertexNormals();
          }
          controls.update();
          renderer.render(scene, camera);
          animation = requestAnimationFrame(draw);
        };
        draw(start);
      })
      .catch(() => setFailed(true));

    return () => {
      disposed = true;
      cancelAnimationFrame(animation);
      observer.disconnect();
      controls?.dispose();
      geometry?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, [airport, lounges, reducedMotion]);

  if (failed || !airport) return null;
  return (
    <section aria-label="Airport terrain" className="rounded-xl border bg-card p-4">
      <h2 className="text-base font-semibold">Terrain around {airport.name}</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Drag to orbit · pinch or scroll to zoom · drag vertically to tilt. The marker is the airport
        reference point; terminal and lounge coordinates aren&apos;t in the current data. Elevation
        tiles: Mapzen Terrarium.
      </p>
      <div ref={hostRef} className="h-56 overflow-hidden rounded-lg sm:h-72" />
    </section>
  );
}
