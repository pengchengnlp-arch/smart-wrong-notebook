/**
 * Vitest 测试环境设置文件
 */
import { vi, beforeEach, afterEach } from 'vitest';

// Mock localStorage for tests that need it
const localStorageMock = (() => {
    let store: Record<string, string> = {};
    return {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, value: string) => {
            store[key] = value;
        }),
        removeItem: vi.fn((key: string) => {
            delete store[key];
        }),
        clear: vi.fn(() => {
            store = {};
        }),
        get length() {
            return Object.keys(store).length;
        },
        key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
    };
})();

// Define window.localStorage for jsdom environment
Object.defineProperty(global, 'localStorage', {
    value: localStorageMock,
    writable: true,
});

// AI 数据授权：默认视为已授权，其余测试专注各自的 AI 流程。
// 验证授权行为的测试在文件顶部调用 vi.unmock('@/lib/ai-consent-store') 使用真实实现。
vi.mock('@/lib/ai-consent-store', () => ({
    hasAiDataConsent: async () => true,
}));

// 普通用户自备 AI：默认视为已配置并放行（仍保留真实的每日额度检查），其余测试专注各自的 AI 流程。
// 验证默认实现行为的测试在文件顶部调用 vi.unmock('@/lib/ai/user-ai-config') 使用真实实现。
vi.mock('@/lib/ai/user-ai-config', () => ({
    authorizeUserAi: async (scope: unknown) => {
        const { checkDailyLimit } = await import('@/lib/ai/daily-limit');
        return checkDailyLimit(scope as Parameters<typeof checkDailyLimit>[0]);
    },
    resolveUserAiConfig: async () => null,
    isSharedAiAllowed: () => true,
    USER_AI_PROVIDER: 'user',
}));

// Reset mocks between tests
beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
});

afterEach(() => {
    vi.restoreAllMocks();
});

// jsdom 未实现 scrollIntoView，Radix Select 打开下拉时调用
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
}

// jsdom 未实现 ResizeObserver，Radix Checkbox 等组件挂载时用 vi.stubGlobal 会影响 restoreAllMocks，这里直接补全局实现
if (typeof globalThis.ResizeObserver === 'undefined') {
    class ResizeObserverStub {
        observe() {}
        unobserve() {}
        disconnect() {}
    }
    Object.defineProperty(globalThis, 'ResizeObserver', { value: ResizeObserverStub, writable: true });
}

// 告知 React 当前处于测试环境：开启后 act() 内部报错、外部更新只告警一次，
// 避免每次状态更新都打刷屏的 "The current testing environment is not configured to support act(...)"
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Export for use in individual tests
export { localStorageMock };
