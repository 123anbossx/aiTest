// 实现计算器方法
function add(a, b) {
  return a + b;
}
export const toolHandlers = {
    add
}
export const toolSchema =[
    {
        type:'function' ,
        function:{
            name:"add",
            description:"计算两个数的和",
            parameters:{
                type:'object',
                properties:{
                    a:{
                        type:'number',
                        description:'第一个数',
                    },
                    b:{
                        type:'number',
                        description:'第二个数',
                    },
                },
                required:['a','b'],
            },
        }
    }
]