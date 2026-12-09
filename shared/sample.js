export function newEvent(id = () => crypto.randomUUID(), now = Date.now()) {
  const date = days => new Date(now+days*86400000).toISOString();
  return {
    title:'',description:'',category:'',venue:'',mode:'Offline',organizer:'',contact:'',
    banner:'',logo:'',startsAt:date(14),endsAt:date(14.125),opensAt:date(-0.01),closesAt:date(13),
    capacity:80,page:{template:'Classic',heading:'',description:'',highlights:'',color:'#3949a7',font:'Modern',sections:[]},
    fields:[
      {id:id(),label:'Full name',type:'short text',required:true,options:[]},
      {id:id(),label:'Phone number',type:'phone',required:false,options:[]}
    ],
    tickets:[{id:id(),name:'General admission',quantity:80}]
  };
}
