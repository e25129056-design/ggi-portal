# Project Overview

## Purpose

GGI Portal is intended to support academic administration for a proposed online postgraduate institution. The current implementation is a limited software foundation; it is not yet a complete student information system or learning management system.

## Current architecture

- `client/`: React single-page application built by Vite.
- `server/`: Express API, Mongoose models and business workflows.
- MongoDB: persistent application data.
- Root npm workspace: shared install/build/test commands.

## Current server flow

The server connects to MongoDB before listening, then serves the built client and API from the same origin. The browser uses an HTTP-only authentication cookie. API write requests require the `x-ggi: 1` header as an additional cross-site request defence.

## Important limitations

- Complete account recovery and email delivery are not implemented.
- MFA and full account deactivation lifecycle are outstanding.
- Student/lecturer learning workflows are incomplete.
- Some workflows require a live MongoDB connection and realistic integration tests.
- No production hosting configuration has been validated.
- No independent security, privacy, accessibility or regulatory audit has been completed.
