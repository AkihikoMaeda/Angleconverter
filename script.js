// ==================== Constants ====================
const toRad = Math.PI / 180;
const toDeg = 180 / Math.PI;

// ==================== DOM Elements ====================
const elements = {
    // Inclination inputs
    valInc: document.getElementById('valInc'),
    valIncNum: document.getElementById('valIncNum'),
    typeInc: document.getElementById('typeInc'),
    incValue: document.getElementById('incValue'),

    // Anteversion inputs
    valAnt: document.getElementById('valAnt'),
    valAntNum: document.getElementById('valAntNum'),
    typeAnt: document.getElementById('typeAnt'),
    antValue: document.getElementById('antValue'),

    // Output elements
    outRI: document.getElementById('outRI'),
    outRA: document.getElementById('outRA'),
    outOI: document.getElementById('outOI'),
    outOA: document.getElementById('outOA'),
    outAI: document.getElementById('outAI'),
    outAA: document.getElementById('outAA'),

    // Canvas
    canvas: document.getElementById('angleCanvas'),

    // Gyroscope elements
    btnToggleGyro: document.getElementById('btnToggleGyro'),
    btnHoldGyro: document.getElementById('btnHoldGyro'),
    btnZeroGyro: document.getElementById('btnZeroGyro'),
    gyroStatusBadge: document.getElementById('gyroStatusBadge'),
    gyroMonitor: document.getElementById('gyroMonitor'),
    gyroPitchVal: document.getElementById('gyroPitchVal'),
    gyroRollVal: document.getElementById('gyroRollVal'),

    // Roll 30 & Yaw elements
    roll30TriggerCard: document.getElementById('roll30TriggerCard'),
    btnLockRoll30: document.getElementById('btnLockRoll30'),
    yawMonitorDisplay: document.getElementById('yawMonitorDisplay'),
    gyroYawVal: document.getElementById('gyroYawVal'),
    btnResetRollLock: document.getElementById('btnResetRollLock'),
    // Roll calibration elements
    btnCalibrateRoll: document.getElementById('btnCalibrateRoll'),
    calibrationContainer: document.getElementById('calibrationContainer'),
    calibrationInstruction: document.getElementById('calibrationInstruction'),
    calibrationVideo: document.getElementById('calibrationVideo'),
    calibrationCanvas: document.getElementById('calibrationCanvas'),
    btnCancelCalibration: document.getElementById('btnCancelCalibration')
};

// ==================== Gyroscope State ====================
let isGyroActive = false;
let isGyroHeld = false;
let rawAlpha = 0;
let rawBeta = 0;
let rawGamma = 0;
let zeroBeta = 0;
let zeroGamma = 0; // retained for legacy zeroing
let zeroRoll = 0; // new roll zero reference from camera calibration


// Roll 30 & Yaw Lock State
let isRoll30Locked = false;
let baseYaw = 0;

// ==================== Canvas Setup ====================
const ctx = elements.canvas.getContext('2d');
let animationFrame;

function setupCanvas() {
    const container = elements.canvas.parentElement;
    const rect = container.getBoundingClientRect();
    const size = Math.min(rect.width - 40, 400);

    // Handle high DPI displays
    const dpr = window.devicePixelRatio || 1;
    elements.canvas.width = size * dpr;
    elements.canvas.height = size * dpr;
    elements.canvas.style.width = `${size}px`;
    elements.canvas.style.height = `${size}px`;

    ctx.scale(dpr, dpr);
}

// ==================== Gyroscope Logic ====================
function toggleGyroscope() {
    if (isGyroActive) {
        stopGyroscope();
        return;
    }

    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        // iOS 13+ permission request
        DeviceOrientationEvent.requestPermission()
            .then(permissionState => {
                if (permissionState === 'granted') {
                    startGyroscope();
                } else {
                    alert('ジャイロセンサーへのアクセスが拒否されました。設定からSafariのモーションと方位のアクセスを許可してください。');
                }
            })
            .catch(err => {
                console.error(err);
                alert('ジャイロセンサーの初期化に失敗しました。');
            });
    } else if ('DeviceOrientationEvent' in window) {
        // Android or non-permission browsers
        startGyroscope();
    } else {
        alert('お使いのデバイス/ブラウザはジャイロセンサーに対応していません。');
    }
}

function startGyroscope() {
    window.addEventListener('deviceorientation', handleOrientation);
    isGyroActive = true;
    isGyroHeld = false;
    isRoll30Locked = false;

    elements.btnToggleGyro.innerHTML = '⏹ 計測ストップ';
    elements.btnToggleGyro.style.background = '#ef4444';
    elements.btnHoldGyro.disabled = false;
    elements.btnZeroGyro.disabled = false;
    elements.gyroStatusBadge.className = 'gyro-badge active';
    elements.gyroStatusBadge.textContent = '計測中';
    elements.gyroMonitor.style.display = 'flex';
}

function stopGyroscope() {
    window.removeEventListener('deviceorientation', handleOrientation);
    isGyroActive = false;
    isGyroHeld = false;
    isRoll30Locked = false;

    elements.btnToggleGyro.innerHTML = '🧭 センサー計測開始';
    elements.btnToggleGyro.style.background = '';
    elements.btnHoldGyro.disabled = true;
    elements.btnHoldGyro.innerHTML = '🔒 角度固定 (ホールド)';
    elements.btnZeroGyro.disabled = true;
    elements.gyroStatusBadge.className = 'gyro-badge inactive';
    elements.gyroStatusBadge.textContent = '未接続';
    elements.gyroMonitor.style.display = 'none';
    elements.roll30TriggerCard.style.display = 'none';
    elements.yawMonitorDisplay.style.display = 'none';
}

function handleOrientation(event) {
    if (!isGyroActive || isGyroHeld) return;

    // Extract orientation angles
    const alpha = event.alpha || 0; // Yaw / Compass (0 to 360)
    const beta = event.beta || 0;   // Front-back pitch (-180 to 180)
    const gamma = event.gamma || 0; // Left-right roll (-90 to 90)

    rawAlpha = alpha;
    rawBeta = beta;
    rawGamma = gamma;

    // Update Pitch/Roll monitor (Roll reflects calibrated zeroRoll reference)
    const calibratedRoll = gamma - zeroRoll;
    elements.gyroPitchVal.textContent = beta.toFixed(1) + '°';
    elements.gyroRollVal.textContent = calibratedRoll.toFixed(1) + '°';

    // 1. Check if Roll is near 60 degrees (e.g. 56° to 64° or >= 56.0°)
    const absRoll = Math.abs(gamma);
    if (!isRoll30Locked) {
        if (Math.abs(absRoll - 60) <= 4.0 || absRoll >= 56.0) {
            elements.roll30TriggerCard.style.display = 'block';
        } else {
            elements.roll30TriggerCard.style.display = 'none';
        }
    }

    // 2. Handling when Roll 60° (AA 30° regulation) is locked; Yaw drives Anteversion, Pitch drives Inclination
    if (isRoll30Locked) {
        // Anteversion (AA) is regulated to 30.0°
        // Anteversion (前捻角) is driven by Yaw change after AA30 lock
        elements.typeAnt.value = 'RA'; // use Radiographic Anteversion for front rotation
        // Compute Yaw delta and map to Anteversion (max 60°)
        let deltaYaw = Math.abs(alpha - baseYaw);
        if (deltaYaw > 180) deltaYaw = 360 - deltaYaw;
        const antAngle = Math.min(60, Math.max(0, deltaYaw));
        elements.valAnt.value = antAngle.toFixed(1);
        elements.valAntNum.value = antAngle.toFixed(1);
        elements.antValue.textContent = antAngle.toFixed(1) + '°';
        // Show Yaw delta for reference
        elements.gyroYawVal.textContent = deltaYaw.toFixed(1) + '°';

        // Calculate Pitch change angle and map to Inclination (外転角)
        let adjBeta = Math.abs(beta - zeroBeta);
        const incAngle = Math.min(90, Math.max(0, adjBeta));
        elements.valInc.value = incAngle.toFixed(1);
        elements.valIncNum.value = incAngle.toFixed(1);
        elements.incValue.textContent = incAngle.toFixed(1) + '°';
        
        // Show Yaw change for reference (does not affect Inclination)



        calculate();
        return;
    }

    // Standard mode: map Roll to Inclination and Pitch to Anteversion
    const adjBeta = Math.abs(beta - zeroBeta);
    const adjGamma = Math.abs(gamma - zeroRoll);

    const incAngle = Math.min(90, Math.max(0, adjGamma));
    const antAngle = Math.min(60, Math.max(0, adjBeta));

    elements.valInc.value = incAngle.toFixed(1);
    elements.valIncNum.value = incAngle.toFixed(1);
    elements.incValue.textContent = incAngle.toFixed(1) + '°';

    elements.valAnt.value = antAngle.toFixed(1);
    elements.valAntNum.value = antAngle.toFixed(1);
    elements.antValue.textContent = antAngle.toFixed(1) + '°';

    calculate();
}

// ==================== Event Listeners ====================
function setupEventListeners() {
    // Gyroscope buttons
    elements.btnToggleGyro.addEventListener('click', toggleGyroscope);

    // Roll 60° (AA 30° regulation) Push Button Lock
    elements.btnLockRoll30.addEventListener('click', () => {
        isRoll30Locked = true;
        baseYaw = rawAlpha;

        // Initialize Anteversion (前捻角) to be driven by Yaw delta after lock
        elements.typeAnt.value = 'RA'; // Radiographic Anteversion will be updated from Yaw
        // Initial Yaw delta is zero; set Anteversion to 0°
        let initDeltaYaw = Math.abs(rawAlpha - baseYaw);
        if (initDeltaYaw > 180) initDeltaYaw = 360 - initDeltaYaw;
        const initAntAngle = Math.min(60, Math.max(0, initDeltaYaw));
        elements.valAnt.value = initAntAngle.toFixed(1);
        elements.valAntNum.value = initAntAngle.toFixed(1);
        elements.antValue.textContent = initAntAngle.toFixed(1) + '°';

        elements.roll30TriggerCard.style.display = 'none';
        elements.yawMonitorDisplay.style.display = 'block';
        elements.gyroStatusBadge.className = 'gyro-badge held';
        elements.gyroStatusBadge.textContent = 'AA 30°固定中';
        calculate();
    });

    // Reset Roll Lock
    elements.btnResetRollLock.addEventListener('click', () => {
        isRoll30Locked = false;
        elements.yawMonitorDisplay.style.display = 'none';
        elements.gyroStatusBadge.className = 'gyro-badge active';
        elements.gyroStatusBadge.textContent = '計測中';
    });

    elements.btnHoldGyro.addEventListener('click', () => {
        isGyroHeld = !isGyroHeld;
        if (isGyroHeld) {
            elements.btnHoldGyro.innerHTML = '🔓 固定解除';
            elements.gyroStatusBadge.className = 'gyro-badge held';
            elements.gyroStatusBadge.textContent = 'ホールド中';
        } else {
            elements.btnHoldGyro.innerHTML = '🔒 角度固定 (ホールド)';
            elements.gyroStatusBadge.className = 'gyro-badge active';
            elements.gyroStatusBadge.textContent = isRoll30Locked ? 'Roll 0°固定中' : '計測中';
        }
    });

    elements.btnZeroGyro.addEventListener('click', () => {
        zeroBeta = rawBeta;
        zeroGamma = rawGamma;
        zeroRoll = rawGamma;
        alert('現在の姿勢を 0° に設定しました。');
    });

    // Inclination slider and number input sync
    elements.valInc.addEventListener('input', (e) => {
        elements.valIncNum.value = e.target.value;
        elements.incValue.textContent = parseFloat(e.target.value).toFixed(1) + '°';
        calculate();
    });

    elements.valIncNum.addEventListener('input', (e) => {
        const value = Math.max(0, Math.min(90, parseFloat(e.target.value) || 0));
        elements.valInc.value = value;
        elements.incValue.textContent = value.toFixed(1) + '°';
        calculate();
    });

    // Anteversion slider and number input sync
    elements.valAnt.addEventListener('input', (e) => {
        elements.valAntNum.value = e.target.value;
        elements.antValue.textContent = parseFloat(e.target.value).toFixed(1) + '°';
        calculate();
    });

    elements.valAntNum.addEventListener('input', (e) => {
        const value = Math.max(0, Math.min(60, parseFloat(e.target.value) || 0));
        elements.valAnt.value = value;
        elements.antValue.textContent = value.toFixed(1) + '°';
        calculate();
    });

    // Type selectors
    elements.typeInc.addEventListener('change', calculate);
    elements.typeAnt.addEventListener('change', calculate);

    // ---- Calibration workflow ----
    function syncCalibrationCanvasSize() {
        const vw = elements.calibrationVideo.videoWidth;
        const vh = elements.calibrationVideo.videoHeight;
        if (vw > 0 && vh > 0 && (elements.calibrationCanvas.width !== vw || elements.calibrationCanvas.height !== vh)) {
            elements.calibrationCanvas.width = vw;
            elements.calibrationCanvas.height = vh;
        }
    }

    // Start calibration when button clicked
    if (elements.btnCalibrateRoll) {
        elements.btnCalibrateRoll.addEventListener('click', () => {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                alert('この環境ではカメラが利用できません。HTTPS でアクセスしてください。');
                return;
            }
            // Clear any previous state before starting
            stopCalibration();

            navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
                .then(stream => {
                    window.calibrationStream = stream;
                    elements.calibrationVideo.srcObject = stream;
                    elements.calibrationContainer.style.display = 'flex';
                    if (elements.calibrationInstruction) {
                        elements.calibrationInstruction.textContent = '① 骨盤右ポイントをタップしてください';
                    }

                    elements.calibrationVideo.onloadedmetadata = () => {
                        syncCalibrationCanvasSize();
                        elements.calibrationVideo.play().catch(() => {});
                    };
                    if (elements.calibrationVideo.readyState >= 1) {
                        syncCalibrationCanvasSize();
                    }

                    window.calibPoints = [];
                    elements.calibrationCanvas.addEventListener('click', onCanvasClick);
                })
                .catch(err => {
                    console.error('Camera error:', err);
                    alert('カメラへのアクセスに失敗しました。設定を確認してください。');
                });
        });
    }

    // Cancel calibration
    if (elements.btnCancelCalibration) {
        elements.btnCancelCalibration.addEventListener('click', () => {
            stopCalibration();
        });
    }

    function onCanvasClick(event) {
        syncCalibrationCanvasSize();
        const canvas = elements.calibrationCanvas;
        const rect = canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0 || canvas.width === 0 || canvas.height === 0) return;

        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const x = (event.clientX - rect.left) * scaleX;
        const y = (event.clientY - rect.top) * scaleY;
        const ctxCal = canvas.getContext('2d');

        // Draw selected point
        ctxCal.fillStyle = window.calibPoints.length === 0 ? '#ef4444' : '#3b82f6';
        ctxCal.beginPath();
        ctxCal.arc(x, y, Math.max(8, canvas.width * 0.015), 0, Math.PI * 2);
        ctxCal.fill();
        ctxCal.strokeStyle = '#ffffff';
        ctxCal.lineWidth = Math.max(2, canvas.width * 0.004);
        ctxCal.stroke();

        window.calibPoints.push({ x, y });

        if (window.calibPoints.length === 1) {
            if (elements.calibrationInstruction) {
                elements.calibrationInstruction.textContent = '② 骨盤左ポイントをタップしてください';
            }
            return;
        }

        if (window.calibPoints.length === 2) {
            // Draw reference line between right and left pelvic points
            ctxCal.beginPath();
            ctxCal.moveTo(window.calibPoints[0].x, window.calibPoints[0].y);
            ctxCal.lineTo(window.calibPoints[1].x, window.calibPoints[1].y);
            ctxCal.strokeStyle = '#10b981';
            ctxCal.lineWidth = Math.max(3, canvas.width * 0.006);
            ctxCal.stroke();

            const dx = window.calibPoints[1].x - window.calibPoints[0].x;
            const dy = window.calibPoints[1].y - window.calibPoints[0].y;
            let angleDeg = Math.atan2(dy, dx) * toDeg;
            // Normalize to [-90, 90] to match DeviceOrientation gamma range
            if (angleDeg > 90) angleDeg -= 180;
            if (angleDeg < -90) angleDeg += 180;

            zeroRoll = angleDeg;
            const displayAngle = angleDeg.toFixed(1);
            setTimeout(() => {
                alert(`基準面が設定されました (Roll基準 = ${displayAngle}°)`);
                stopCalibration();
            }, 150);
        }
    }

    function stopCalibration() {
        elements.calibrationCanvas.removeEventListener('click', onCanvasClick);
        if (window.calibrationStream) {
            window.calibrationStream.getTracks().forEach(t => t.stop());
            window.calibrationStream = null;
        }
        elements.calibrationVideo.srcObject = null;
        elements.calibrationContainer.style.display = 'none';
        const ctxCal = elements.calibrationCanvas.getContext('2d');
        ctxCal.clearRect(0, 0, elements.calibrationCanvas.width, elements.calibrationCanvas.height);
        window.calibPoints = [];
    }
}

// ==================== Calculation Logic ====================
function calculate() {
    const incVal = parseFloat(elements.valInc.value);
    const antVal = parseFloat(elements.valAnt.value);
    const incType = elements.typeInc.value;
    const antType = elements.typeAnt.value;

    if (isNaN(incVal) || isNaN(antVal)) return;

    // Convert input to RI, RA based on input types
    // Following the exact logic from the original implementation
    let RI, RA;

    if (incType === 'RI' && antType === 'RA') {
        RI = incVal;
        RA = antVal;
    } else if (incType === 'RI' && antType === 'AA') {
        RI = incVal;
        RA = Math.asin(Math.sin(antVal * toRad) * Math.cos(incVal * toRad)) * toDeg;
    } else if (incType === 'RI' && antType === 'OA') {
        RI = incVal;
        RA = Math.asin(Math.tan(antVal * toRad) * Math.tan(incVal * toRad)) * toDeg;
    } else if (incType === 'AI' && antType === 'AA') {
        const ai = incVal * toRad;
        const aa = antVal * toRad;
        RI = Math.atan(Math.tan(ai) * Math.cos(aa)) * toDeg;
        RA = Math.asin(Math.sin(aa) * Math.sin(ai)) * toDeg;
    } else if (incType === 'OI' && antType === 'OA') {
        const oi = incVal * toRad;
        const oa = antVal * toRad;
        RI = Math.acos(Math.cos(oi) * Math.cos(oa)) * toDeg;
        RA = Math.atan(Math.sin(oi) * Math.tan(oa)) * toDeg;
    } else if (incType === 'OI' && antType === 'RA') {
        RI = Math.asin(Math.sin(incVal * toRad) / Math.cos(antVal * toRad)) * toDeg;
        RA = antVal;
    } else if (incType === 'OI' && antType === 'AA') {
        // Operative Inc + Anatomical Ant (Murray eq. 152)
        RI = Math.atan(Math.tan(incVal * toRad) / Math.cos(antVal * toRad)) * toDeg;
        RA = Math.asin(Math.sin(antVal * toRad) * Math.cos(RI * toRad)) * toDeg;
    } else if (incType === 'AI' && antType === 'OA') {
        // Anatomical Inc + Operative Ant (Murray eq. 153)
        const OA = antVal * toRad;
        const AI = incVal * toRad;
        const AA = Math.atan(Math.sin(OA) / Math.tan(AI)) * toDeg;
        RI = Math.atan(Math.tan(AI) * Math.cos(AA * toRad)) * toDeg;
        RA = Math.asin(Math.sin(AA * toRad) * Math.sin(AI)) * toDeg;
    } else if (incType === 'AI' && antType === 'RA') {
        RI = Math.acos(Math.cos(incVal * toRad) / Math.cos(antVal * toRad)) * toDeg;
        RA = antVal;
    } else {
        // Fallback for any remaining combinations
        RI = incVal;
        RA = antVal;
    }

    // Calculate all other definitions from RI, RA
    const ri = RI * toRad;
    const ra = RA * toRad;

    // Radiographic → Operative (Murray Appendix 1)
    const OI = Math.asin(Math.sin(ri) * Math.cos(ra)) * toDeg;
    const OA = Math.atan(Math.tan(ra) / Math.sin(ri)) * toDeg;

    // Radiographic → Anatomical (Murray Appendix 1)
    const AI = Math.acos(Math.cos(ri) * Math.cos(ra)) * toDeg;
    const AA = Math.asin(Math.sin(ra) / Math.sin(AI * toRad)) * toDeg;

    // Update display with animation
    updateDisplay(RI, RA, OI, OA, AI, AA);

    // Update visualization
    drawVisualization(RI, RA, OI, OA, AI, AA);
}

// ==================== Display Update ====================
function updateDisplay(RI, RA, OI, OA, AI, AA) {
    animateValue(elements.outRI, RI);
    animateValue(elements.outRA, RA);
    animateValue(elements.outOI, OI);
    animateValue(elements.outOA, OA);
    animateValue(elements.outAI, AI);
    animateValue(elements.outAA, AA);
}

function animateValue(element, targetValue) {
    const currentText = element.textContent;
    const currentValue = currentText === '-' ? 0 : parseFloat(currentText);
    const target = targetValue;
    const duration = 300;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Easing function
        const easeProgress = 1 - Math.pow(1 - progress, 3);

        const value = currentValue + (target - currentValue) * easeProgress;
        element.textContent = value.toFixed(1) + '°';

        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }

    requestAnimationFrame(update);
}

// ==================== Visualization ====================
function drawVisualization(RI, RA, OI, OA, AI, AA) {
    const width = elements.canvas.width;
    const height = elements.canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.35;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Draw background circle
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(51, 65, 85, 0.3)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(
            centerX + Math.cos(angle) * radius,
            centerY + Math.sin(angle) * radius
        );
        ctx.stroke();
    }

    // Draw angle arcs
    drawAngleArc(centerX, centerY, radius * 0.6, RI, '#ef4444', 'RI');
    drawAngleArc(centerX, centerY, radius * 0.7, OI, '#f59e0b', 'OI');
    drawAngleArc(centerX, centerY, radius * 0.8, AI, '#10b981', 'AI');

    // Draw anteversion indicator
    const antAngle = (RA * toRad);
    const antX = centerX + Math.cos(antAngle - Math.PI / 2) * radius * 0.5;
    const antY = centerY + Math.sin(antAngle - Math.PI / 2) * radius * 0.5;

    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(antX, antY);
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Draw center point
    ctx.beginPath();
    ctx.arc(centerX, centerY, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
}

function drawAngleArc(cx, cy, radius, angle, color, label) {
    const angleRad = angle * toRad;

    // Draw arc
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + angleRad);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Draw end point
    const endX = cx + Math.cos(angleRad - Math.PI / 2) * radius;
    const endY = cy + Math.sin(angleRad - Math.PI / 2) * radius;

    ctx.beginPath();
    ctx.arc(endX, endY, 6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    // Draw label
    const labelX = cx + Math.cos(angleRad - Math.PI / 2) * (radius + 20);
    const labelY = cy + Math.sin(angleRad - Math.PI / 2) * (radius + 20);

    ctx.fillStyle = color;
    ctx.font = 'bold 14px Inter';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, labelX, labelY);
}

// ==================== Initialization ====================
function init() {
    setupCanvas();
    setupEventListeners();
    calculate();

    // Handle window resize
    window.addEventListener('resize', () => {
        setupCanvas();
        calculate();
    });
}

// Start the application
init();
