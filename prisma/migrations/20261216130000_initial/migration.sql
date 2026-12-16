-- CreateTable
CREATE TABLE `Customer` (
    `id` CHAR(36) NOT NULL,
    `phone` VARCHAR(16) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Customer_phone_key`(`phone`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BenefitProcess` (
    `id` CHAR(36) NOT NULL,
    `customerId` CHAR(36) NOT NULL,
    `stage` ENUM('RECEIVED', 'IN_ANALYSIS', 'APPROVED', 'DENIED') NOT NULL,
    `lastMovementDate` DATE NOT NULL,
    `internalObservation` TEXT NOT NULL,

    UNIQUE INDEX `BenefitProcess_customerId_key`(`customerId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProcessPendingItem` (
    `id` CHAR(36) NOT NULL,
    `processId` CHAR(36) NOT NULL,
    `code` ENUM('IDENTITY_DOCUMENT', 'BIRTH_CERTIFICATE', 'BANK_DETAILS') NOT NULL,

    UNIQUE INDEX `ProcessPendingItem_processId_code_key`(`processId`, `code`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InboundEvent` (
    `channel` VARCHAR(16) NOT NULL,
    `eventId` CHAR(36) NOT NULL,
    `subjectDigest` CHAR(64) NOT NULL,
    `payloadDigest` CHAR(64) NOT NULL,
    `receivedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `status` ENUM('ADMITTED', 'RATE_LIMITED') NOT NULL,

    INDEX `InboundEvent_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`channel`, `eventId`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RateLimitBucket` (
    `scope` VARCHAR(16) NOT NULL,
    `subjectDigest` CHAR(64) NOT NULL,
    `windowStart` DATETIME(3) NOT NULL,
    `count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `expiresAt` DATETIME(3) NOT NULL,

    INDEX `RateLimitBucket_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`scope`, `subjectDigest`, `windowStart`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Handoff` (
    `id` CHAR(36) NOT NULL,
    `customerId` CHAR(36) NOT NULL,
    `channel` VARCHAR(16) NOT NULL,
    `eventId` CHAR(36) NOT NULL,
    `reason` ENUM('OUT_OF_SCOPE', 'CUSTOMER_REQUEST', 'UNSAFE_REQUEST', 'MODEL_UNAVAILABLE', 'INVALID_MODEL_DECISION', 'INVALID_PROCESS_DATA') NOT NULL,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Handoff_customerId_createdAt_idx`(`customerId`, `createdAt`),
    UNIQUE INDEX `Handoff_channel_eventId_key`(`channel`, `eventId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditEvent` (
    `id` CHAR(36) NOT NULL,
    `channel` VARCHAR(16) NOT NULL,
    `eventId` CHAR(36) NOT NULL,
    `action` ENUM('ADMISSION', 'TOOL', 'RESPONSE') NOT NULL,
    `decision` ENUM('ACCEPTED', 'REFUSED', 'ERROR') NOT NULL,
    `toolName` ENUM('consultar_andamento', 'transferir_para_atendente') NULL,
    `reason` ENUM('OUT_OF_SCOPE', 'CUSTOMER_REQUEST', 'UNSAFE_REQUEST', 'MODEL_UNAVAILABLE', 'INVALID_MODEL_DECISION', 'INVALID_PROCESS_DATA') NULL,
    `messageDigest` CHAR(64) NOT NULL,
    `messageLength` INTEGER UNSIGNED NOT NULL,
    `durationMs` INTEGER UNSIGNED NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditEvent_channel_eventId_idx`(`channel`, `eventId`),
    INDEX `AuditEvent_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `BenefitProcess` ADD CONSTRAINT `BenefitProcess_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcessPendingItem` ADD CONSTRAINT `ProcessPendingItem_processId_fkey` FOREIGN KEY (`processId`) REFERENCES `BenefitProcess`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Handoff` ADD CONSTRAINT `Handoff_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Handoff` ADD CONSTRAINT `Handoff_channel_eventId_fkey` FOREIGN KEY (`channel`, `eventId`) REFERENCES `InboundEvent`(`channel`, `eventId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditEvent` ADD CONSTRAINT `AuditEvent_channel_eventId_fkey` FOREIGN KEY (`channel`, `eventId`) REFERENCES `InboundEvent`(`channel`, `eventId`) ON DELETE RESTRICT ON UPDATE CASCADE;
