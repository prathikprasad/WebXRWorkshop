// Step 1: Import Three.js
import * as THREE from 'three';
// Step 2: Import ARButton
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';
// Import XRControllerModelFactory for controller visuals
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';
// Import FBXLoader
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

let scene, camera, renderer, cone;
let objects = []; // Array to store small objects
let tempMatrix = new THREE.Matrix4(); // Temporary matrix for controller interaction
let controller1, controller2, controllerGrip1, controllerGrip2;
let grabbedObject = null; // Track the currently grabbed object
let grabbedController = null;
let imageMesh; // Variable to store the image mesh

init();
renderer.setAnimationLoop(animate);

function init() {
    // Create Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff); // White background

    // Create Camera
    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);

    // Create Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    document.body.appendChild(renderer.domElement);
    renderer.xr.enabled = true; // Enable WebXR
    document.body.appendChild(ARButton.createButton(renderer)); // Add AR button

    // Load the FBX model to replace the red cone
    const loader = new FBXLoader();
    const modelPath = './models/model.fbx'; // Path to the FBX model
    loader.load(
        modelPath,
        (fbx) => {
            cone = fbx; // Replace the cone variable with the loaded model
            cone.position.set(0, 0.1, -2); // Match the original cone's position
            cone.scale.set(0.01, 0.01, 0.01); // Adjust scale to ensure visibility

            // Traverse the model to ensure materials and textures are applied
            cone.traverse((child) => {
                if (child.isMesh) {
                    child.castShadow = true; // Enable shadows
                    child.receiveShadow = true; // Enable shadows

                    // Check if the material exists and apply a default color if missing
                    if (child.material) {
                        if (!child.material.map) {
                            child.material.color.set(0xf8420b); // Set default red color
                        }
                        child.material.needsUpdate = true; // Ensure the material updates
                    }
                }
            });

            scene.add(cone);
            console.log('FBX model loaded successfully:', cone);
        },
        (xhr) => {
            console.log(`Model loading progress: ${(xhr.loaded / xhr.total) * 100}%`);
        },
        (error) => {
            console.error('An error occurred while loading the FBX model:', error);
        }
    );

    // Create small objects around the cone
    const geometries = [
        new THREE.SphereGeometry(0.15, 16, 16), // Sphere
        new THREE.BoxGeometry(0.2, 0.2, 0.2), // Cube
        new THREE.ConeGeometry(0.1, 0.3, 16), // Cone
        new THREE.CylinderGeometry(0.1, 0.1, 0.3, 16), // Cylinder
        new THREE.TorusGeometry(0.1, 0.03, 16, 100), // Torus
        new THREE.TetrahedronGeometry(0.15), // Tetrahedron
        new THREE.DodecahedronGeometry(0.15), // Dodecahedron
        new THREE.OctahedronGeometry(0.15), // Octahedron
        new THREE.TorusKnotGeometry(0.1, 0.03, 100, 16), // Torus Knot
        new THREE.PlaneGeometry(0.2, 0.2), // Plane
    ];

    for (let i = 0; i < 40; i++) {
        const randomGeometry = geometries[Math.floor(Math.random() * geometries.length)]; // Random shape
        const randomColor = Math.random() * 0xffffff; // Random color
        const smallMaterial = new THREE.MeshBasicMaterial({ color: randomColor }); // Assign random color
        const object = new THREE.Mesh(randomGeometry, smallMaterial);
        object.position.set(
            (Math.random() - 0.5) * 4, // Random x position
            0.01, // Fixed y position
            (Math.random() - 0.5) * 4 // Random z position
        );
        object.userData = { velocity: new THREE.Vector3(), isFalling: false }; // Initialize userData
        scene.add(object);
        objects.push(object);
    }

    // Load an image as a texture
    const textureLoader = new THREE.TextureLoader();
    const imageTexture = textureLoader.load('./image.png'); // Path to the image file
    const imageMaterial = new THREE.MeshBasicMaterial({ map: imageTexture });
    const imageGeometry = new THREE.PlaneGeometry(3, 1); // Plane geometry for the image
    imageMesh = new THREE.Mesh(imageGeometry, imageMaterial);
    imageMesh.position.set(0, 2, -2); // Initial position in the scene
    scene.add(imageMesh);

    // Add controllers for interaction
    controller1 = renderer.xr.getController(0);
    controller2 = renderer.xr.getController(1);
    controller1.addEventListener('squeezestart', onSqueezeStart);
    controller1.addEventListener('squeezeend', onSqueezeEnd);
    controller2.addEventListener('squeezestart', onSqueezeStart);
    controller2.addEventListener('squeezeend', onSqueezeEnd);
    scene.add(controller1);
    scene.add(controller2);

    // Add controller visuals
    const controllerModelFactory = new XRControllerModelFactory();
    controllerGrip1 = renderer.xr.getControllerGrip(0);
    controllerGrip1.add(controllerModelFactory.createControllerModel(controllerGrip1));
    scene.add(controllerGrip1);

    controllerGrip2 = renderer.xr.getControllerGrip(1);
    controllerGrip2.add(controllerModelFactory.createControllerModel(controllerGrip2));
    scene.add(controllerGrip2);

    // Add lighting to the scene
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5); // Soft white light
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(5, 10, 7.5); // Position the light
    scene.add(directionalLight);

    // Handle Window Resize
    window.addEventListener('resize', onWindowResize, false);
}

function onSqueezeStart(event) {
    const controller = event.target;
    const controllerPosition = new THREE.Vector3();
    controller.getWorldPosition(controllerPosition);

    // Check for nearby objects to grab
    for (const object of objects) {
        if (controllerPosition.distanceTo(object.position) < 0.5) {
            grabbedObject = object;
            grabbedController = controller; // Store the controller that grabbed the object
            break;
        }
    }
}

function onSqueezeEnd(event) {
    if (grabbedObject) {
        // Set the object's position to the controller's position before releasing
        const controller = event.target;
        const controllerPosition = new THREE.Vector3();
        controller.getWorldPosition(controllerPosition);
        grabbedObject.position.copy(controllerPosition);

        // Calculate direction toward the cone
        const directionToCone = new THREE.Vector3();
        directionToCone.subVectors(cone.position, grabbedObject.position).normalize();

        // Set velocity toward the cone
        grabbedObject.userData.velocity.copy(directionToCone.multiplyScalar(0.02)); // Slow movement
        grabbedObject.userData.isFalling = false; // Disable gravity
        grabbedObject = null;
    }
}

function animate() {
    // Update positions of objects with velocity
    for (const object of objects) {
        if (object.userData.velocity) {
            object.position.add(object.userData.velocity);

            // Stop movement if the object is very close to the cone
            if (object.position.distanceTo(cone.position) < 0.1) {
                object.userData.velocity.set(0, 0, 0); // Stop movement
            }
        }
    }

    // If an object is grabbed, move it with the controller
    if (grabbedObject && grabbedController) {
        tempMatrix.identity().extractRotation(grabbedObject.matrixWorld);
        grabbedObject.position.setFromMatrixPosition(grabbedController.matrixWorld);
        grabbedObject.userData.velocity.set(0, 0, 0); // Reset velocity
        grabbedObject.userData.isFalling = false; // Disable gravity
    }
    renderer.render(scene, camera);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}