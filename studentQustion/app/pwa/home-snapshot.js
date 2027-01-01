'use strict';
(function(global){
  function dayDifference(value,today){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return null;const d=(Date.parse(value+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;return Number.isInteger(d)?d:null;}
  function fixedStatus(task,history,today){
    if(!history?.changeDate)return 'new';
    const now=new Date(today+'T00:00:00Z'),difference=dayDifference(history.changeDate,today);if(difference===null)return 'new';const days=-difference;
    if(!Number.isInteger(days)||days<0)return 'new';
    const valid=task.cycleType==='daily'?days===0:task.cycleType==='week'?days<=(now.getUTCDay()+6)%7:task.cycleType==='month'?today.slice(0,7)===history.changeDate.slice(0,7):task.cycleType==='days'?days<=Number(task.cycleValue):false;
    return valid?history.status:'new';
  }
  function fixedVisible(task,history,today){
    if(task.todate&&task.todate<today)return false;if(!task.fromdate)return true;
    const days=dayDifference(task.fromdate,today);if(days===null)return false;if(days<0)return fixedStatus(task,history,today)!=='over';if(days===0)return true;
    const now=new Date(today+'T00:00:00Z'),end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+2,0));
    const limit=task.cycleType==='daily'?1:task.cycleType==='week'?13-(now.getUTCDay()+6)%7:task.cycleType==='month'?(end-now)/86400000:task.cycleType==='days'&&/^[1-9]\d{0,8}$/.test(task.cycleValue||'')?Number(task.cycleValue):null;
    return limit!==null&&days<=limit;
  }
  function create(data,user,selected){
    const today=data.today,tiles=(data.tiles||[]).filter(tile=>tile.tileID!==1),tileIDs=new Set(tiles.map(tile=>tile.tileID)),tasks=data.tasks||[],history=data.fixedHistory||[],cycles=data.cycles||[],visible=new Set();
    for(const [id,type] of [[2,'important'],[3,'once'],[5,'loop']]){
      if(!tileIDs.has(id))continue;
      const range=(data.types||[]).find(row=>row.code===type),before=range?.beforeDays??(type==='important'?50:5),after=range?.afterDays??(type==='important'?300:10);
      for(const task of tasks){
        if(task.taskType!==type)continue;
        const days=dayDifference(task.fromdate,today);
        const included=type==='loop'?fixedVisible(task,history.find(row=>row.taskID===task.taskID),today)&&(!task.cycleType||cycles.some(cycle=>cycle.code===task.cycleType)):days!==null&&days>=-before&&days<=after;
        if(included)visible.add(task.taskID);
      }
    }
    if(tileIDs.has(6))for(const task of tasks){const include=['important','once'].includes(task.taskType)?task.fromdate===today:task.taskType==='loop'&&(!task.todate||task.todate>=today)&&((task.fromdate&&task.fromdate<=today)||history.some(row=>row.taskID===task.taskID&&row.changeDate===today));if(include)visible.add(task.taskID);}
    const rows=tasks.filter(task=>visible.has(task.taskID)).map(({taskID,userName,taskName,taskType,fromdate,startTime,todate,status,cycleType,cycleValue})=>({taskID,userName,taskName,taskType,fromdate,startTime,todate,status,cycleType,cycleValue}));
    const scope=selected?(data.users||[]).find(row=>row.userID===selected)?.userName||selected:user.userGroup==='admin'?'すべて':user.userName;
    return {scope,tasks:rows,problems:[],home:{today,tiles:tiles.map(({tileID,tileName})=>({tileID,tileName})),types:(data.types||[]).map(({code,beforeDays,afterDays})=>({code,beforeDays,afterDays})),cycles:cycles.map(({code,name})=>({code,name})),statuses:(data.statuses||[]).map(({code,name})=>({code,name})),fixedHistory:history.filter(row=>visible.has(row.taskID)).map(({taskID,changeDate,status})=>({taskID,changeDate,status})),counts:tileIDs.has(4)?data.counts||[]:[]}};
  }
  global.OfflineHomeSnapshot={create};
})(window);
