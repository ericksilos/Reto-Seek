# language: es
Feature: Transferencias entre usuarios
  Como usuario de la billetera
  Quiero transferir dinero a otro usuario
  Para enviarle fondos sin utilizar efectivo

  # Agrega entre tres y cinco escenarios seleccionados por riesgo.
  # Usa reglas y resultados observables; evita describir clics de interfaz.
  # Relaciona cada escenario con un requisito o regla en assessment.md.

  Antecedentes:
    Dado que la cuenta del usuario origen está activa y autenticada

  @happy-path @regression
  Escenario: Transferencia exitosa con saldo suficiente
    Dado que el usuario cuenta con un saldo disponible de 500.00
    Cuando solicita transferir 150.00 al destinatario "usr_88321"
    Entonces la transferencia se procesa exitosamente
    Y el nuevo saldo disponible de la cuenta es 350.00

  @boundary @exception
  Escenario: Rechazo de transferencia por saldo insuficiente
    Dado que el usuario cuenta con un saldo disponible de 20.00
    Cuando solicita transferir 50.00 al destinatario "usr_88321"
    Entonces la transferencia es rechazada por regla de negocio
    Y la API responde con estado HTTP 422 y el código de error "INSUFFICIENT_FUNDS"

  @security @business-rules
  Escenario: Rechazo de transferencia al exceder el límite máximo permitido
    Dado que el usuario cuenta con un saldo disponible de 15000.00
    Cuando solicita transferir 10001.00 al destinatario "usr_88321"
    Entonces la transferencia es rechazada por regla de negocio
    Y la API responde indicando que se excedió el límite máximo por transacción

  @resilience @idempotency
  Escenario: Prevención de cobro duplicado mediante clave de idempotencia
    Dado que se procesó una transferencia de 100.00 con la clave "tx_unique_9921"
    Cuando se reintenta el envío de la misma solicitud con la clave "tx_unique_9921"
    Entonces la API no genera un nuevo débito en la cuenta
    Y retorna el resultado y la confirmación de la transacción original

