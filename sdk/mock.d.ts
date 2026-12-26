export type MockOptions={mode?:'ok'|'expired'|'rate'|'retry'|'failure';size?:number};
export function createMock(options?:MockOptions):(path:string)=>Promise<Response>;
export function simulate(options?:MockOptions):Promise<{total:number;complete:boolean;pages:{path:string;status:number;count:number}[];error?:{code:number;message:string}}>;
