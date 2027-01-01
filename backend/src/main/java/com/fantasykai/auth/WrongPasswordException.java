package com.fantasykai.auth;

/** A signed-in member gave a password that isn't theirs. */
public class WrongPasswordException extends RuntimeException {

    public WrongPasswordException(String message) {
        super(message);
    }
}
