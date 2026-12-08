import 'reflect-metadata';
import { Logger } from '@nestjs/common';

// Keep test output readable: silence Nest's logger during unit tests.
Logger.overrideLogger(false);
