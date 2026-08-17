import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { startMockServer, stopMockServer, baseUrl } from './support/mock-server.js';

describe('Suite de Pruebas de Integración - Servicio de Transferencias (SDD)', () => {

  before(async () => {
    await startMockServer();
  });

  after(async () => {
    await stopMockServer();
  });

  // Prueba 1: Happy Path (PASS)
  it('Debe realizar una transferencia exitosa cuando los datos y el saldo son válidos', async () => {
    const payload = {
      senderId: 'USR-001',
      recipientId: 'USR-002',
      amount: 50.00,
      currency: 'PEN'
    };

    const response = await fetch(`${baseUrl}/api/v1/transfers`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': 'Bearer valid-token'
      },
      body: JSON.stringify(payload)
    });

    assert.strictEqual(response.status, 201, 'El estado esperado es 201 Created');
  });

  // Prueba 2: Validación de entrada (PASS)
  it('Debe rechazar la transferencia cuando el monto es cero o negativo', async () => {
    const payload = {
      senderId: 'USR-001',
      recipientId: 'USR-002',
      amount: -50.00,
      currency: 'PEN'
    };

    const response = await fetch(`${baseUrl}/api/v1/transfers`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': 'Bearer valid-token'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    assert.strictEqual(response.status, 400, 'El estado esperado es 400 Bad Request');
    assert.strictEqual(data.code, 'INVALID_AMOUNT', 'El código de error debe ser INVALID_AMOUNT');
  });

  // Prueba 3: Brecha detectada / Expectativa de Contrato (FAIL ESPERADO)
  it('Debe responder HTTP 422 con payload estandarizado al intentar transferir con saldo insuficiente', async () => {
    const payload = {
      senderId: 'USR-LOW-BALANCE',
      recipientId: 'USR-002',
      amount: 9999.00,
      currency: 'PEN'
    };

    const response = await fetch(`${baseUrl}/api/v1/transfers`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': 'Bearer valid-token'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    assert.strictEqual(response.status, 422, 'El contrato especifica HTTP 422 para regla de negocio no cumplida');
    assert.strictEqual(data.code, 'INSUFFICIENT_FUNDS', 'El campo code debe ser INSUFFICIENT_FUNDS');
  });

  // Prueba 4: Verificación de Límite Máximo por Transacción (FAIL ESPERADO)
  it('Debe rechazar transferencias que excedan el límite máximo permitido por operación ($10,000)', async () => {
    const payload = {
      senderId: 'USR-001',
      recipientId: 'USR-002',
      amount: 15000.00,
      currency: 'PEN'
    };

    const response = await fetch(`${baseUrl}/api/v1/transfers`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': 'Bearer valid-token'
      },
      body: JSON.stringify(payload)
    });

    assert.strictEqual(response.status, 400, 'Debe retornar 400 Bad Request por exceder el límite permitido');
  });

  // Prueba 5: Idempotencia mediante Header HTTP (PASS)
  it('Debe procesar correctamente las solicitudes que incluyen clave de idempotencia', async () => {
    const payload = {
      senderId: 'USR-001',
      recipientId: 'USR-002',
      amount: 25.00,
      currency: 'PEN'
    };

    const response = await fetch(`${baseUrl}/api/v1/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer valid-token',
        'X-Idempotency-Key': 'tx_idempotent_test_001'
      },
      body: JSON.stringify(payload)
    });

    assert.strictEqual(response.status, 201, 'Debe aceptar solicitudes con header de idempotencia');
  });

});