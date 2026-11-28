import { ControlInput, VehicleConfig, VehicleState } from './types';

export const DEFAULT_VEHICLE_CONFIG: VehicleConfig = {
  maxSpeed: 440,           // Velocidad punta alta (puede superar los 100 km/h en bajadas prolongadas)
  acceleration: 115,       // Torque progresivo: arranque dócil, requiere tiempo e inercia para ganar velocidad
  brakingPower: 980,       // Freno de palanca con zapata de respuesta inmediata y firme para controlar la velocidad
  reverseSpeed: 80,        // Marcha atrás moderada
  turnSpeed: 4.6,          // Respuesta de giro ágil en horquillas y curvas cerradas sin subviraje
  grip: 0.94,              // Balineras con excelente agarre al asfalto
  drag: 0.988,             // Inercia alta que conserva el impulso
  offroadFriction: 0.62,   // Fricción si pisa la berma
  length: 16,              // Tamaño reducido para ocupar exactamente un carril de la vía real
  width: 8,                // Proporción idéntica a la pista de prueba
};

export const TOUR_VEHICLE_CONFIG: VehicleConfig = {
  maxSpeed: 200,           // Velocidad tope suave (~44 km/h) para contemplación turística
  acceleration: 85,        // Torque muy suave
  brakingPower: 980,       // Freno de zapata ultra-seguro
  reverseSpeed: 70,
  turnSpeed: 4.8,          // Giro ágil y controlable
  grip: 0.96,              // Máximo agarre en el asfalto
  drag: 0.982,
  offroadFriction: 0.70,
  length: 16,
  width: 8,
};

export class Vehicle {
  public state: VehicleState;
  public config: VehicleConfig;
  private angularVelocity: number = 0;

  constructor(startX: number, startY: number, startAngle: number, config: VehicleConfig = DEFAULT_VEHICLE_CONFIG) {
    this.config = { ...config };
    this.state = {
      x: startX,
      y: startY,
      z: 0,
      elevationMeters: 1907,
      pitch: 0,
      roll: 0,
      angle: startAngle,
      speed: 0,
      vx: 0,
      vy: 0,
      driftFactor: 0,
      steer: 0,
      braking: false,
      offroad: false,
      distanceAlongTrack: 0,
      lapFinished: false,
    };
  }

  setConfig(config: Partial<VehicleConfig>): void {
    this.config = { ...this.config, ...config };
  }

  reset(x: number, y: number, angle: number, z: number = 0, elevationMeters: number = 1907): void {
    this.state.x = x;
    this.state.y = y;
    this.state.z = z;
    this.state.elevationMeters = elevationMeters;
    this.state.pitch = 0;
    this.state.roll = 0;
    this.state.angle = angle;
    this.state.speed = 0;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.driftFactor = 0;
    this.state.steer = 0;
    this.state.braking = false;
    this.state.offroad = false;
    this.state.distanceAlongTrack = 0;
    this.state.lapFinished = false;
    this.angularVelocity = 0;
  }

  /**
   * @param slopeGrade Pendiente en unidades de juego (dz/dx), usada para el cabeceo visual.
   * @param realGrade  Pendiente real de la vía (m/m, negativa = bajada), usada por la gravedad.
   */
  update(
    input: ControlInput,
    dt: number,
    isOffroad: boolean,
    terrainZ: number = 0,
    elevationMeters: number = 1907,
    slopeGrade: number = 0,
    realGrade: number = slopeGrade
  ): void {
    this.state.offroad = isOffroad;
    this.state.z += (terrainZ - this.state.z) * 0.25;
    this.state.elevationMeters = elevationMeters;
    this.state.braking = input.brake > 0 || input.handbrake;

    // Cabeceo por pendiente (subida / bajada)
    this.state.pitch = Math.max(-0.25, Math.min(0.25, slopeGrade * 0.5));

    // 1. Aceleración y frenado longitudinal
    const forwardX = Math.cos(this.state.angle);
    const forwardY = Math.sin(this.state.angle);
    const rightX = -Math.sin(this.state.angle);
    const rightY = Math.cos(this.state.angle);

    let forwardSpeed = this.state.vx * forwardX + this.state.vy * forwardY;
    let lateralSpeed = this.state.vx * rightX + this.state.vy * rightY;

    // Gravedad: el carro de rodillos gana impulso cuesta abajo y lo pierde cuesta arriba.
    // En una bajada del 8 % rueda solo; para coronar un alto hay que empujar.
    const grade = Math.max(-0.14, Math.min(0.14, realGrade));
    const gravityAccel = -grade * 540 * (forwardSpeed >= 0 ? 1 : -1);
    const slopeSpeedFactor = Math.max(0.85, Math.min(1.14, 1 - grade * 1.5));

    const roadMaxSpeed = this.config.maxSpeed * slopeSpeedFactor;
    const effectiveMaxSpeed = isOffroad ? roadMaxSpeed * this.config.offroadFriction : roadMaxSpeed;

    // Curva de torque progresivo: el carro arranca dócil y se demora en construir velocidad máxima (100+ km/h)
    const speedRatioToMax = Math.max(0, Math.min(1, Math.abs(forwardSpeed) / (effectiveMaxSpeed || 1)));
    const torqueCurve = Math.max(0.18, 1 - 0.82 * speedRatioToMax);
    const pushAccel = input.throttle * this.config.acceleration * torqueCurve;

    // Resistencia aerodinámica que crece fuertemente a altas velocidades: llegar a 100+ km/h exige una bajada prolongada y limpia
    const aeroResistance = Math.pow(speedRatioToMax, 2.0) * 240;
    const netGravity = forwardSpeed >= 0 ? Math.max(0, gravityAccel - aeroResistance) : gravityAccel;

    if (input.throttle > 0) {
      if (forwardSpeed < effectiveMaxSpeed) {
        forwardSpeed += (pushAccel + netGravity) * dt;
        if (forwardSpeed > effectiveMaxSpeed) forwardSpeed = effectiveMaxSpeed;
      }
    } else if (Math.abs(forwardSpeed) > 4 || grade < -0.015) {
      // Sin empuje: la pendiente manda
      forwardSpeed += (gravityAccel > 0 ? netGravity : gravityAccel) * dt;
    }

    // Por encima del límite (fin de una bajada, entrada a la berma) la velocidad sobrante se disipa
    if (forwardSpeed > effectiveMaxSpeed) {
      forwardSpeed = Math.max(effectiveMaxSpeed, forwardSpeed - (isOffroad ? 520 : 220) * dt);
    }

    if (input.brake > 0) {
      if (forwardSpeed > 10) {
        forwardSpeed -= input.brake * this.config.brakingPower * dt;
        if (forwardSpeed < 0) forwardSpeed = 0;
      } else {
        forwardSpeed -= input.brake * (this.config.acceleration * 0.5) * dt;
        if (forwardSpeed < -this.config.reverseSpeed) {
          forwardSpeed = -this.config.reverseSpeed;
        }
      }
    }

    if (input.handbrake && forwardSpeed > 0) {
      forwardSpeed = Math.max(0, forwardSpeed - 150 * dt);
    }

    // Fricción de rodadura y aire
    if (input.throttle === 0 && input.brake === 0) {
      forwardSpeed *= Math.pow(this.config.drag, dt * 60);
      if (Math.abs(forwardSpeed) < 2 && Math.abs(grade) < 0.015) forwardSpeed = 0;
    }

    // 2. Giro y dirección
    const speedRatio = Math.min(1, Math.abs(forwardSpeed) / (this.config.maxSpeed * 0.22));
    const highSpeedDamp = 1 / (1 + (Math.abs(forwardSpeed) / this.config.maxSpeed) * 0.30);
    // Con la zapata clavada la cola se cruza: el derrape cierra el giro en las horquillas
    const driftBoost = input.handbrake ? 1.55 : 1;
    const steerFactor = speedRatio * highSpeedDamp * driftBoost;

    const targetAngularVelocity = input.steer * this.config.turnSpeed * steerFactor * (forwardSpeed >= 0 ? 1 : -1);
    this.angularVelocity = this.angularVelocity * 0.62 + targetAngularVelocity * 0.38;
    this.state.angle += this.angularVelocity * dt;
    this.state.steer += (input.steer - this.state.steer) * 0.40;

    // Roll (inclinación lateral en virajes)
    this.state.roll = this.angularVelocity * 0.08;

    // 3. Fricción lateral y agarre de balineras
    let currentGrip = isOffroad ? 0.65 : this.config.grip;
    if (input.handbrake) {
      currentGrip = 0.38; // Derrape controlado con palanca de zapata
    }

    lateralSpeed *= Math.pow(1 - currentGrip, dt * 10);
    this.state.driftFactor = Math.min(1, Math.abs(lateralSpeed) / 100);

    // 4. Vector de velocidad global
    const newForwardX = Math.cos(this.state.angle);
    const newForwardY = Math.sin(this.state.angle);
    const newRightX = -Math.sin(this.state.angle);
    const newRightY = Math.cos(this.state.angle);

    this.state.vx = forwardSpeed * newForwardX + lateralSpeed * newRightX;
    this.state.vy = forwardSpeed * newForwardY + lateralSpeed * newRightY;
    this.state.speed = forwardSpeed;

    // 5. Integración de posición
    this.state.x += this.state.vx * dt;
    this.state.y += this.state.vy * dt;
  }

  respawn(trackX: number, trackY: number, trackAngle: number, trackZ: number = 0, elevationMeters: number = 1907): void {
    this.state.x = trackX;
    this.state.y = trackY;
    this.state.z = trackZ;
    this.state.elevationMeters = elevationMeters;
    this.state.angle = trackAngle;
    this.state.speed = 0;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.driftFactor = 0;
    this.state.steer = 0;
    this.state.braking = false;
    this.state.pitch = 0;
    this.state.roll = 0;
    this.angularVelocity = 0;
  }
}
