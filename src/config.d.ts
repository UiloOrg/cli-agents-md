export interface RulesConfig {
  always?: string[];
  resident?: string[];
}

export declare function defineRulesConfig<T extends RulesConfig>(config: T): T;
