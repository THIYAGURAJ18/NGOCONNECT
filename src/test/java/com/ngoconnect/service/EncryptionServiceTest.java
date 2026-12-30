package com.ngoconnect.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class EncryptionServiceTest {

    @Test
    void encryptAndDecryptRoundTrip() {
        EncryptionService service = new EncryptionService("test-encryption-key-for-unit-tests-only");
        String plaintext = "12345678901234";
        String enc1 = service.encrypt(plaintext);
        String enc2 = service.encrypt(plaintext);

        assertNotNull(enc1);
        assertNotEquals(plaintext, enc1);
        assertNotEquals(enc1, enc2, "Random IV must produce distinct ciphertexts");
        assertEquals(plaintext, service.decrypt(enc1));
        assertEquals(plaintext, service.decrypt(enc2));
        assertEquals("1234", EncryptionService.last4(plaintext));
    }

    @Test
    void missingKeyThrowsClearError() {
        EncryptionService service = new EncryptionService("");
        assertFalse(service.isConfigured());
        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> service.encrypt("ABCDE1234F"));
        assertTrue(ex.getMessage().contains("ENCRYPTION_KEY"));
    }
}
