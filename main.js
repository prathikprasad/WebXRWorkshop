// Step 1: Import Three.js
import * as THREE from 'three';
// Step 9: Import ARButton
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';
let scene, camera, renderer, cube;
init();
renderer.setAnimationLoop(animate);
//Step 2: Function to initialize the scene
function init() {
    // Step 3: Create Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff); // white background
    // Step 4: Create Camera
    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight,
        0.01, 20);
    // Step 5: Create Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    document.body.appendChild(renderer.domElement);
    renderer.xr.enabled = true; // Enable WebXR (Step 9)
    document.body.appendChild(ARButton.createButton(renderer)); // Add AR button (Step 9)
    // Step 6: Create a Cube
    const geometry = new THREE.ConeGeometry(0.5, 0.5, 15, 1);
    const material = new THREE.MeshNormalMaterial();
    //const material = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
    cube = new THREE.Mesh(geometry, material);
    cube.position.set(0, 0, -1);
    scene.add(cube);
    window.addEventListener('resize', onWindowResize, false);
}
// Step 7: Render the Scene
function animate() {
    if (cube) {
        //cube.rotation.x += 0.01;
        cube.rotation.y += 0.01;
    }
    renderer.render(scene, camera);
}
// Step 8: Handle Window Resize
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}