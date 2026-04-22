"use client";

import { useRef, useEffect, useState, Suspense } from "react";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as THREE from "three";
import { Mesh } from "three";
import { useThemeStore } from "@/lib/store";

interface BottleMultiAngleViewProps {
  labelImage: string | null;
  capColor?: string;
  height?: string;
  showInstructions?: boolean;
}

function InteractiveBottleView({
  labelImage,
  capColor,
}: {
  labelImage: string | null;
  capColor: string;
}) {
  const controlsRef = useRef<any>(null);
  const [bottleCenter, setBottleCenter] = useState<THREE.Vector3 | null>(null);
  const { camera, gl, scene } = useThree();
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    if (bottleCenter && !isInitialized) {
      const fitCamera = () => {
        const box = new THREE.Box3().setFromObject(scene);
        if (!box.isEmpty() && camera instanceof THREE.PerspectiveCamera) {
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());

          const aspect =
            gl.domElement.clientWidth / gl.domElement.clientHeight || 1;
          const fovRad = (camera.fov * Math.PI) / 180 / 2;

          const distanceForHeight = size.y / 2 / Math.tan(fovRad);
          const horizontalFov = 2 * Math.atan(Math.tan(fovRad) * aspect);
          const distanceForWidth =
            Math.max(size.x, size.z) / 2 / Math.tan(horizontalFov / 2);

          const cameraDistance =
            Math.max(distanceForHeight, distanceForWidth) * 1.4;

          camera.position.set(center.x, center.y, center.z + cameraDistance);
          camera.lookAt(center);
          camera.updateProjectionMatrix();

          if (controlsRef.current) {
            controlsRef.current.target.copy(center);
            controlsRef.current.update();
          }

          setIsInitialized(true);
        }
      };

      const timer = setTimeout(fitCamera, 200);
      return () => clearTimeout(timer);
    }
  }, [bottleCenter, camera, gl, scene, isInitialized]);

  return (
    <>
      <Suspense
        fallback={
          <mesh>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#cccccc" />
          </mesh>
        }
      >
        <BottleModelWithCenter
          labelImage={labelImage}
          capColor={capColor}
          onCenterChange={setBottleCenter}
        />
      </Suspense>
      {bottleCenter && (
        <OrbitControls
          ref={controlsRef}
          enableZoom={false}
          enablePan={false}
          minPolarAngle={Math.PI / 6}
          maxPolarAngle={Math.PI - Math.PI / 6}
          target={bottleCenter}
        />
      )}
    </>
  );
}

function BottleModelWithCenter({
  labelImage,
  capColor,
  onCenterChange,
}: {
  labelImage: string | null;
  capColor: string;
  onCenterChange: (center: THREE.Vector3 | null) => void;
}) {
  const gltf = useLoader(GLTFLoader, "/bottle4.glb");
  const capMeshesRef = useRef<Mesh[]>([]);
  const labelRef = useRef<Mesh>(null);
  const labelOriginalMaterialRef = useRef<THREE.MeshStandardMaterial | null>(
    null,
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [textureLoadError, setTextureLoadError] = useState<string | null>(null);

  // ── 1. Parse GLTF scene once ────────────────────────────────────────────────
  useEffect(() => {
    gltf.scene.rotation.y = Math.PI;

    let labelFound = false;
    const capMeshes: Mesh[] = [];

    gltf.scene.traverse((child) => {
      if (child instanceof Mesh) {
        const meshName = child.name.toLowerCase();

        if (meshName.includes("cap")) {
          capMeshes.push(child);
        } else if (meshName === "label") {
          labelRef.current = child;
          labelFound = true;
          if (child.material instanceof THREE.MeshStandardMaterial) {
            // Clone the original material so we always have a clean reference
            labelOriginalMaterialRef.current = child.material.clone();
            child.material.side = THREE.DoubleSide;
          }
        }
      }
    });

    capMeshesRef.current = capMeshes;

    if (!labelFound) {
      console.warn("Label mesh not found in model. Available meshes:");
      gltf.scene.traverse((child) => {
        if (child instanceof Mesh) console.log("  -", child.name);
      });
    }

    setIsLoaded(true);
  }, [gltf]);

  // ── 2. Set bottle center for camera ─────────────────────────────────────────
  useEffect(() => {
    if (isLoaded) {
      const box = new THREE.Box3().setFromObject(gltf.scene);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        onCenterChange(center);
      }
    }
  }, [isLoaded, gltf.scene, onCenterChange]);

  // ── 3. Apply cap color ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!isLoaded) return;
    const capColorObj = new THREE.Color(capColor);
    const capMaterial = new THREE.MeshStandardMaterial({
      color: capColorObj,
      roughness: 0.3,
      metalness: 0.2,
    });
    capMeshesRef.current.forEach((mesh) => {
      mesh.material = capMaterial.clone();
    });
  }, [capColor, isLoaded]);

  // ── 4. Load & apply label texture ───────────────────────────────────────────
  useEffect(() => {
    if (!isLoaded || !labelRef.current) {
      console.log("[Label Texture] ⏳ Waiting for model to load:", {
        isLoaded,
        hasLabelRef: !!labelRef.current,
      });
      return;
    }

    setTextureLoadError(null);

    // Reset to original material first so previous texture is always cleared
    if (labelRef.current && labelOriginalMaterialRef.current) {
      const currentMaterial = labelRef.current.material;
      if (
        currentMaterial instanceof THREE.MeshStandardMaterial &&
        currentMaterial.map &&
        currentMaterial !== labelOriginalMaterialRef.current &&
        currentMaterial.map !== labelOriginalMaterialRef.current?.map
      ) {
        currentMaterial.map.dispose();
        currentMaterial.dispose();
      }
      labelRef.current.material = labelOriginalMaterialRef.current.clone();
    }

    if (
      !labelImage ||
      typeof labelImage !== "string" ||
      labelImage.trim() === ""
    ) {
      console.log(
        "[Label Texture] ℹ️ No label image provided, using default material",
      );
      return;
    }

    const trimmedUrl = labelImage.trim();
    const isDataUrl = trimmedUrl.startsWith("data:");
    const isExternalUrl =
      trimmedUrl.startsWith("http://") || trimmedUrl.startsWith("https://");
    const isRelativeUrl = trimmedUrl.startsWith("/");

    console.log("[Label Texture] 🔍 Analyzing label image URL:", {
      url: trimmedUrl.substring(0, 100),
      isDataUrl,
      isExternalUrl,
      isRelativeUrl,
      length: trimmedUrl.length,
    });

    if (!isDataUrl && !isExternalUrl && !isRelativeUrl) {
      console.error(
        "[Label Texture] ❌ Unrecognised URL format:",
        trimmedUrl.substring(0, 100),
      );
      return;
    }

    let isCancelled = false;
    let ownedTexture: THREE.Texture | null = null;

    // ── Helper: apply a loaded texture to the label mesh ──────────────────────
    const applyTexture = (texture: THREE.Texture) => {
      if (isCancelled || !labelRef.current) {
        texture.dispose();
        ownedTexture = null;
        return;
      }

      ownedTexture = texture;

      const LABEL_UV_WIDTH = 2081;
      const LABEL_UV_HEIGHT = 544;
      const LABEL_UV_ASPECT = LABEL_UV_WIDTH / LABEL_UV_HEIGHT;

      const image = texture.image as HTMLImageElement | null;
      const imageWidth = image?.width ?? 1;
      const imageHeight = image?.height ?? 1;
      const imageAspect = imageWidth / imageHeight;

      texture.flipY = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = 16;

      let repeatX: number, repeatY: number, offsetX: number, offsetY: number;

      if (imageAspect > LABEL_UV_ASPECT) {
        repeatY = 1.0;
        repeatX = imageAspect / LABEL_UV_ASPECT;
        offsetX = (1 - repeatX) / 2;
        offsetY = 0;
      } else {
        repeatX = 1.0;
        repeatY = LABEL_UV_ASPECT / imageAspect;
        offsetX = 0;
        offsetY = (1 - repeatY) / 2;
      }

      texture.repeat.set(repeatX, repeatY);
      texture.offset.set(offsetX, offsetY);
      texture.needsUpdate = true;

      // Dispose old material
      const prevMaterial = labelRef.current.material;
      if (
        prevMaterial instanceof THREE.MeshStandardMaterial &&
        prevMaterial.map &&
        prevMaterial !== labelOriginalMaterialRef.current
      ) {
        prevMaterial.map.dispose();
        prevMaterial.dispose();
      }

      // Clone original material to keep its base properties
      const newMaterial =
        labelOriginalMaterialRef.current instanceof THREE.MeshStandardMaterial
          ? (labelOriginalMaterialRef.current.clone() as THREE.MeshStandardMaterial)
          : new THREE.MeshStandardMaterial();

      newMaterial.map = texture;
      newMaterial.roughness = 0.3;
      newMaterial.metalness = 0.1;
      newMaterial.side = THREE.DoubleSide;
      newMaterial.transparent = false;
      newMaterial.opacity = 1.0;
      newMaterial.needsUpdate = true;

      labelRef.current.material = newMaterial;
      labelRef.current.visible = true;
      labelRef.current.updateMatrixWorld(true);

      const geometry = labelRef.current.geometry;
      if (geometry?.attributes.uv) {
        geometry.attributes.uv.needsUpdate = true;
        geometry.computeBoundingBox();
      }

      console.log("[Label Texture] ✅ Applied successfully");
    };

    // ── Helper: reset to original material on error ────────────────────────────
    const handleError = (message: string) => {
      if (isCancelled) return;
      console.error("[Label Texture] ❌ Load failed:", message);
      setTextureLoadError(message);
      if (labelRef.current && labelOriginalMaterialRef.current) {
        labelRef.current.material = labelOriginalMaterialRef.current.clone();
      }
    };

    // ── Load via fetch → blob URL (fixes CORS cache issues for external URLs) ──
    const loadViaBlob = async (url: string) => {
      try {
        console.log(
          "[Label Texture] ▶ Fetching as blob (cache:no-cache):",
          url.substring(0, 100),
        );

        const response = await fetch(url, {
          mode: "cors",
          cache: "no-cache", // Forces fresh request so CORS headers are present
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status} ${response.statusText}`);
        }

        const blob = await response.blob();

        if (isCancelled) return;

        const objectUrl = URL.createObjectURL(blob);

        const loader = new THREE.TextureLoader();
        loader.load(
          objectUrl,
          (texture) => {
            URL.revokeObjectURL(objectUrl);
            console.log("[Label Texture] ✅ Blob texture loaded:", {
              width: texture.image?.width,
              height: texture.image?.height,
            });
            applyTexture(texture);
          },
          undefined,
          (err) => {
            URL.revokeObjectURL(objectUrl);
            handleError(`Blob load failed: ${err}`);
          },
        );
      } catch (err: any) {
        if (isCancelled) return;
        handleError(err?.message || String(err));
      }
    };

    // ── Load data: URLs directly (no fetch needed) ─────────────────────────────
    const loadDirect = (url: string) => {
      console.log("[Label Texture] ▶ Loading data URL directly");
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (texture) => {
          console.log("[Label Texture] ✅ Direct texture loaded");
          applyTexture(texture);
        },
        undefined,
        (err) => handleError(`Direct load failed: ${err}`),
      );
    };

    // ── Route based on URL type ────────────────────────────────────────────────
    if (isDataUrl) {
      // data: URLs are same-origin by definition — load directly
      loadDirect(trimmedUrl);
    } else {
      // External (S3) or relative URLs — use blob fetch to bypass CORS cache
      loadViaBlob(trimmedUrl);
    }

    // ── Cleanup ────────────────────────────────────────────────────────────────
    return () => {
      isCancelled = true;

      if (ownedTexture) {
        console.log("[Label Texture] 🧹 Cleanup: Disposing unused texture");
        ownedTexture.dispose();
        ownedTexture = null;
      }

      if (labelRef.current) {
        const currentMaterial = labelRef.current.material;
        if (
          currentMaterial instanceof THREE.MeshStandardMaterial &&
          currentMaterial.map &&
          currentMaterial !== labelOriginalMaterialRef.current &&
          currentMaterial.map !== labelOriginalMaterialRef.current?.map
        ) {
          currentMaterial.map.dispose();
          currentMaterial.dispose();
          if (labelOriginalMaterialRef.current) {
            labelRef.current.material =
              labelOriginalMaterialRef.current.clone();
          }
        }
      }
    };
  }, [labelImage, isLoaded]);

  return <primitive object={gltf.scene} />;
}

export default function BottleMultiAngleView({
  labelImage,
  capColor = "#ffffff",
  height = "500px",
  showInstructions = true,
}: BottleMultiAngleViewProps) {
  const { theme } = useThemeStore();
  const backgroundColor = theme === "dark" ? "#000000" : "#f5f5f5";

  return (
    <div className="w-full">
      {showInstructions && (
        <div className="mb-4">
          <p
            className="text-sm font-medium mb-2"
            style={{ color: "var(--text-muted)" }}
          >
            Interactive 3D Preview — Drag to rotate
          </p>
        </div>
      )}
      <div
        className="w-full rounded-lg border overflow-hidden"
        style={{
          borderColor: "var(--border-color)",
          height: height,
          minHeight: "400px",
          backgroundColor: backgroundColor,
        }}
      >
        <Canvas
          style={{ width: "100%", height: "100%" }}
          camera={{ position: [0, 0, 12], fov: 45, near: 0.1, far: 1000 }}
          gl={{ antialias: true, alpha: false }}
          onCreated={({ camera }) => {
            camera.lookAt(0, 0, 0);
          }}
        >
          <color attach="background" args={[backgroundColor]} />
          <ambientLight intensity={theme === "dark" ? 0.8 : 0.6} />
          <directionalLight
            position={[10, 10, 5]}
            intensity={theme === "dark" ? 1.2 : 1}
          />
          <directionalLight
            position={[-10, -10, -5]}
            intensity={theme === "dark" ? 0.6 : 0.5}
          />
          <pointLight
            position={[0, 10, 0]}
            intensity={theme === "dark" ? 0.4 : 0.3}
          />
          <InteractiveBottleView labelImage={labelImage} capColor={capColor} />
        </Canvas>
      </div>
      {showInstructions && (
        <div className="mt-4 flex items-center justify-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-blue-500"></div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Drag to rotate
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
